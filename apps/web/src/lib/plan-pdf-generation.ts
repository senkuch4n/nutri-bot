import "server-only";
// HU-032a (SDD 7.7): generación del PDF del plan. Con predeterminado del consultorio → ese diseño; sin predeterminado o con
// `useSystem` → el diseño de Numa. El diseño SIEMPRE sale del servidor (predeterminado del tenant de la sesión): nadie pasa
// un designId para generar. Si el diseño no se puede renderizar, NO se llama a savePlanPdf: el PDF anterior queda intacto.
import { prisma } from "@nutri-bot/db";
import { getPlan, savePlanPdf, type TenantRef } from "@nutri-bot/db/domain";
import { getDefaultDocumentDesign, getDocumentAssetsForRender } from "@nutri-bot/db/domain/documentDesigns";
import { NUMA_PLAN_DESIGN, collectDesignAssetIds, parseDocumentDesign } from "@nutri-bot/core/document-design";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { toMealView } from "@/lib/meal-view";
import { PdfRenderBusyError, runPdfRender } from "@/lib/pdf-render-queue";
import { loadDesignBranding } from "@/lib/document-design/design-branding";
import { DesignRenderError } from "@/lib/document-design/design-render-error";
import { loadPlanPatientData } from "@/lib/document-design/plan-patient-data";
import { renderDesignedPlanPdf } from "@/lib/document-design/render-plan-design";
import type { DesignAssets } from "@/lib/document-design/types";

export type PlanPdfGenerationResult =
  | { ok: true; designName: string | null }
  | { ok: false; code: "design_render_failed"; designName: string; error: string }
  | { ok: false; code: "busy"; error: string }
  | { ok: false; code: "error"; error: string };

type GenerationPatient = { phone: string; whatsappJid: string };

function planFileName(title: string): string {
  return `plan-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}.pdf`;
}

export async function generatePlanPdf(
  t: TenantRef,
  planId: string,
  opts?: { useSystem?: boolean },
): Promise<PlanPdfGenerationResult & { patient?: GenerationPatient }> {
  try {
    const plan = await getPlan(t, planId);
    if (!plan) return { ok: false, code: "error", error: "Plan no encontrado" };
    const patient = await prisma.patient.findUniqueOrThrow({
      where: { id_tenantId: { id: plan.patientId, tenantId: t.tenantId } },
    });
    const fileName = planFileName(plan.title);
    const patientOut: GenerationPatient = { phone: patient.phone, whatsappJid: patient.whatsappJid };
    const issuedAt = new Date();

    const design = opts?.useSystem ? null : await getDefaultDocumentDesign(t, "PLAN");
    const content = design ? design.content : NUMA_PLAN_DESIGN;
    const parsed = parseDocumentDesign(content);
    const [branding, assets] = await Promise.all([
      loadDesignBranding(t),
      parsed.ok ? getDocumentAssetsForRender(t, collectDesignAssetIds(parsed.content)) : Promise.resolve<DesignAssets>(new Map()),
    ]);
    const input = {
      planTitle: plan.title,
      planNotes: plan.notes,
      patientName: patient.name ?? patient.phone,
      patientData: await loadPlanPatientData(t, patient, issuedAt, branding.timeZone),
      meals: toMealView(plan.meals),
      sections: plan.sections.map(({ title, body }) => ({ title, body })),
      issuedAt,
    };
    let buffer: Buffer;
    try {
      buffer = await runPdfRender(() => renderDesignedPlanPdf(content, input, branding, assets));
    } catch (err) {
      if (!(err instanceof DesignRenderError)) throw err;
      // Sin PII: solo ids y la razón.
      console.error(`[design] render_failed reason=${err.reason} designId=${design?.id ?? "system"} planId=${planId}`);
      if (!design) return { ok: false, code: "error", error: "No pudimos generar el PDF. Probá de nuevo." };
      return { ok: false, code: "design_render_failed", designName: design.name, error: DESIGN_TEXT.renderFailed(design.name) };
    }
    await savePlanPdf(t, planId, { data: buffer, fileName, design: design ? { id: design.id, revision: design.revision } : null });
    return { ok: true, designName: design?.name ?? null, patient: patientOut };
  } catch (err) {
    if (err instanceof PdfRenderBusyError) return { ok: false, code: "busy", error: DESIGN_TEXT.renderBusy };
    return { ok: false, code: "error", error: err instanceof Error ? err.message : "Error generando el PDF" };
  }
}
