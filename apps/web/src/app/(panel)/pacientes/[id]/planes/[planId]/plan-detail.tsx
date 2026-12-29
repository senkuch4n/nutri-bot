import { notFound } from "next/navigation";
import { MorphDialogTitle } from "@/components/primitives/morph-dialog";
import { prisma } from "@nutri-bot/db";
import {
  getPlan, getPlanConsultationId, getPlanPdfDesignInfo, getPlanTarget, getTenantProfessional, listFoods, listMeasuresForPicker,
} from "@nutri-bot/db/domain";
import { computeAgeYears, computePlanMicronutrients, dayKeyInTz, formatDate, formatDateTime, formatInTimeZone } from "@nutri-bot/core";
import { toFoodOption } from "@/lib/food-option";
import { requirePageContext } from "@/lib/tenant-context";
import { templateMeals } from "@/app/(panel)/plantillas/template-view";
import { initialDayFor } from "@/components/weekly-menu/day-param";
import type { PlanTargetView } from "@/components/weekly-menu/day-target-strip";
import { toMicronutrientItems } from "@/lib/meal-view";
import { PlanMicronutrientsSection } from "@/components/plan-micronutrients";
import { PlanEditor } from "./plan-editor";
import { planPdfDesignView } from "./plan-pdf-design-view";

const fmtKg = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

/**
 * Detalle del plan: lo usan la página (`/pacientes/<id>/planes/<planId>`) y el modal de la ficha
 * (`(directorio)/@modal/(.)[id]/planes/[planId]`), donde reemplaza a la ficha en el mismo diálogo.
 * En el modal, volver a la ficha también queda adentro (Next intercepta el link a la ficha).
 */
export async function PlanDetail({
  id,
  planId,
  dia,
  variant,
}: {
  id: string;
  planId: string;
  /** ?dia= (día del menú semanal). */
  dia: string | string[] | undefined;
  variant: "page" | "modal";
}) {
  // HU-025: plan del consultorio de la sesión; uno de otro consultorio → notFound(), como inexistente.
  const ctx = await requirePageContext();
  const [plan, foods, pro, planTarget, measures, pdfDesignInfo] = await Promise.all([
    getPlan(ctx, planId),
    listFoods(ctx, { activeOnly: true, source: "SARA2" }),
    getTenantProfessional(ctx.tenantId),
    getPlanTarget(ctx, planId),
    listMeasuresForPicker(ctx),
    getPlanPdfDesignInfo(ctx, planId), // HU-032a
  ]);
  if (!plan || plan.patientId !== id) notFound();

  const [patient, latestEntry] = await Promise.all([
    prisma.patient.findUniqueOrThrow({ where: { id_tenantId: { id, tenantId: ctx.tenantId } } }),
    prisma.evolutionEntry.findFirst({
      where: { patientId: id, tenantId: ctx.tenantId, weightKg: { not: null } },
      orderBy: { recordedAt: "desc" },
    }),
  ]);
  // HU-018b (D7): objetivo = prescripción de la consulta que indicó el plan, o la más reciente.
  const target: PlanTargetView | null = planTarget
    ? {
        kcal: planTarget.kcal,
        protein: planTarget.protein,
        carbs: planTarget.carbs,
        fat: planTarget.fat,
        sourceLabel: `Objetivo: consulta del ${formatInTimeZone(planTarget.consultedAt, pro.timezone, "dd/MM/yyyy")}`,
      }
    : null;
  // D11: sin objetivo, el aviso lleva a la consulta del plan o, si no tiene, a la pestaña Consultas.
  const planConsultationId = target ? null : await getPlanConsultationId(ctx, plan.id);
  const targetMissingHref = target
    ? null
    : planConsultationId
      ? `/pacientes/${id}/consultas/${planConsultationId}`
      : `/pacientes/${id}?tab=consultas`;
  const at = new Date();
  const micronutrients = computePlanMicronutrients(
    toMicronutrientItems(plan.meals), patient, at, pro.timezone,
  );
  const age = patient.birthDate ? computeAgeYears(patient.birthDate, at, pro.timezone) : null;
  const about = [
    age !== null ? `${age} años` : null,
    latestEntry?.weightKg ? `${fmtKg.format(Number(latestEntry.weightKg))} kg` : null,
  ].filter(Boolean).join(", ");
  const updated = dayKeyInTz(plan.updatedAt, pro.timezone) === dayKeyInTz(at, pro.timezone)
    ? "actualizado hoy"
    : `actualizado el ${formatDate(plan.updatedAt, pro.timezone)}`;

  return (
    // Acento en negro en todo el plan (botones, links, avisos): globals.css, .ink-accent.
    <div className="ink-accent">
      {/* El diálogo necesita su título (Radix); el visible es el de la nube. */}
      {variant === "modal" ? <MorphDialogTitle className="sr-only">{plan.title}</MorphDialogTitle> : null}
      <PlanEditor
        // Otro plan es otra pantalla: nada de lo que se estaba editando pasa de uno a otro.
        key={plan.id}
        plan={{ id: plan.id, title: plan.title, notes: plan.notes, status: plan.status, updated }}
        patient={{ id, name: patient.name ?? patient.phone, about: about || null }}
        meals={templateMeals(plan.meals)}
        foods={foods.map(toFoodOption)}
        measures={measures}
        sections={plan.sections.map(({ id: sectionId, title, body }) => ({ id: sectionId, title, body }))}
        target={target}
        targetMissingHref={targetMissingHref}
        initialDay={initialDayFor(dia, plan.meals)}
        pdf={{
          hasPdf: Boolean(plan.pdfGeneratedAt),
          generatedAtLabel: plan.pdfGeneratedAt ? formatDateTime(plan.pdfGeneratedAt, pro.timezone) : null,
          patientPhone: patient.phone,
          design: planPdfDesignView(Boolean(plan.pdfGeneratedAt), pdfDesignInfo),
        }}
        micronutrients={<PlanMicronutrientsSection result={micronutrients} />}
        variant={variant}
      />
    </div>
  );
}
