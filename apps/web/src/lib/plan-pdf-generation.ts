import "server-only";
// HU-032a (SDD 7.7): generación del PDF del plan. Con predeterminado del consultorio → PDF con diseño;
// sin predeterminado o con `useLegacy` → exactamente el PDF de siempre (plan-pdf.tsx). El diseño SIEMPRE
// sale del servidor (predeterminado del tenant de la sesión): nadie pasa un designId para generar.
// Si el diseño no se puede renderizar, NO se llama a savePlanPdf: el PDF anterior queda intacto.
import { prisma } from "@nutri-bot/db";
import { getPlan, getTenantProfessional, savePlanPdf, type TenantRef } from "@nutri-bot/db/domain";
import { getDefaultDocumentDesign, getDocumentAssetsForRender } from "@nutri-bot/db/domain/documentDesigns";
import { collectDesignAssetIds, parseDocumentDesign } from "@nutri-bot/core/document-design";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { toMealView } from "@/lib/meal-view";
import { renderPlanPdf } from "@/lib/plan-pdf";
import { PdfRenderBusyError, runPdfRender } from "@/lib/pdf-render-queue";
import { loadDesignBranding } from "@/lib/document-design/design-branding";
import { DesignRenderError } from "@/lib/document-design/design-render-error";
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
  opts?: { useLegacy?: boolean },
): Promise<PlanPdfGenerationResult & { patient?: GenerationPatient }> {
  try {
    const plan = await getPlan(t, planId);
    if (!plan) return { ok: false, code: "error", error: "Plan no encontrado" };
    const patient = await prisma.patient.findUniqueOrThrow({
      where: { id_tenantId: { id: plan.patientId, tenantId: t.tenantId } },
    });
    const fileName = planFileName(plan.title);
    const generatedAtLabel = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(new Date());
    const patientOut: GenerationPatient = { phone: patient.phone, whatsappJid: patient.whatsappJid };
    const sections = plan.sections.map(({ title, body }) => ({ title, body }));
    const meals = toMealView(plan.meals);

    const design = opts?.useLegacy ? null : await getDefaultDocumentDesign(t, "PLAN");
    if (design) {
      const parsed = parseDocumentDesign(design.content);
      const [branding, assets] = await Promise.all([
        loadDesignBranding(t),
        parsed.ok ? getDocumentAssetsForRender(t, collectDesignAssetIds(parsed.content)) : Promise.resolve<DesignAssets>(new Map()),
      ]);
      let buffer: Buffer;
      try {
        buffer = await runPdfRender(() =>
          renderDesignedPlanPdf(
            design.content,
            {
              planTitle: plan.title,
              planNotes: plan.notes,
              patientName: patient.name ?? patient.phone,
              meals,
              generatedAtLabel,
              sections,
              issuedAt: new Date(),
            },
            branding,
            assets,
          ),
        );
      } catch (err) {
        if (!(err instanceof DesignRenderError)) throw err;
        // Sin PII: solo ids y la razón.
        console.error(`[design] render_failed reason=${err.reason} designId=${design.id} planId=${planId}`);
        return { ok: false, code: "design_render_failed", designName: design.name, error: DESIGN_TEXT.renderFailed(design.name) };
      }
      await savePlanPdf(t, planId, { data: buffer, fileName, design: { id: design.id, revision: design.revision } });
      return { ok: true, designName: design.name, patient: patientOut };
    }

    // Legacy: exactamente las entradas de siempre (antes buildAndSavePdf en planes/[planId]/actions.ts).
    const pro = await getTenantProfessional(t.tenantId);
    // HU-025b-1: el logo es el de la profesional del consultorio (antes Professional(1)).
    const logoRow = await prisma.professional.findUnique({
      where: { id_tenantId: { id: pro.id, tenantId: t.tenantId } },
      select: { logoData: true, logoMimeType: true },
    });
    const buffer = await runPdfRender(() =>
      renderPlanPdf({
        planTitle: plan.title,
        planNotes: plan.notes,
        patientName: patient.name ?? patient.phone,
        professionalName: pro.name,
        logo: logoRow?.logoData && logoRow.logoMimeType ? { data: logoRow.logoData, mimeType: logoRow.logoMimeType } : null,
        meals,
        generatedAtLabel,
        accentColor: pro.pdfAccentColor,
        footerText: pro.pdfFooterText,
        // HU-020 (D9): textos del plan.
        sections,
      }),
    );
    await savePlanPdf(t, planId, { data: buffer, fileName, design: null });
    return { ok: true, designName: null, patient: patientOut };
  } catch (err) {
    if (err instanceof PdfRenderBusyError) return { ok: false, code: "busy", error: DESIGN_TEXT.renderBusy };
    return { ok: false, code: "error", error: err instanceof Error ? err.message : "Error generando el PDF" };
  }
}
