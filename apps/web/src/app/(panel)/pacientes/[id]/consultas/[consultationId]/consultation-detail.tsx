import { notFound } from "next/navigation";
import { CalendarDays, CalendarSearch } from "lucide-react";
import {
  CONSULTATION_TEXT,
  ISAK_REPORT_TEXT,
  buildAnthropometricDiagnosis,
  buildIsakStudy,
  buildIsakSummary,
  canDeleteConsultation,
  computeAgeMonths,
  computeAgeYears,
  dayKeyInTz,
  formatConsultationDay,
  formatDateTime,
  formatInTimeZone,
  getRequirementBlockingMissing,
  initialRequirementDraft,
  missingFormulaDataMessage,
  type SourcedMeasurement,
} from "@nutri-bot/core";
import {
  getAnthropometricReportMeta,
  getConsultation,
  getPreviousIsakStudy,
  getReferencePrescription,
  getRequirementContextForConsultation,
  getTenantProfessional,
  listPatientPlans,
  toIsakMeasures,
  toPrescriptionSnapshot,
} from "@nutri-bot/db/domain";
import { Alert, Button, ButtonLink, Card, PageHeader } from "@/components/ui";
import { toEvolutionRow } from "@/lib/evolution-rows";
import { MorphDialogTitle } from "@/components/primitives/morph-dialog";
import { requirePageContext } from "@/lib/tenant-context";
import { ConsultationDateSheet } from "../../consultation-date-sheet";
import { AnthropometricDiagnosisCard, type DiagnosisSourceKey } from "./anthropometric-diagnosis";
import { ConsultationMeasurements } from "./consultation-measurements";
import { ConsultationNotes } from "./consultation-notes";
import { ConsultationPlan, type PlanOption } from "./consultation-plan";
import { ConsultationMoreMenu } from "./delete-consultation-button";
import { IsakCard } from "./isak-card";
import type { CalculatorProps } from "./requirement-calculator";
import { RequirementSection } from "./requirement-section";
import { StickyAside } from "./sticky-aside";

const planStatusRank = { ACTIVE: 0, DRAFT: 1, ARCHIVED: 2 } as const;

/**
 * Detalle de una consulta (HU-003): mediciones, diagnóstico y requerimiento (HU-004), plan indicado y notas.
 * Lo usan la página (`/pacientes/<id>/consultas/<consultationId>`) y el modal de la ficha
 * (`(directorio)/@modal/(.)[id]/consultas/[consultationId]`), donde reemplaza a la ficha en el mismo diálogo.
 */
export async function ConsultationDetail({
  id,
  consultationId,
  isak,
  aviso,
  variant,
}: {
  id: string;
  consultationId: string;
  /** ?isak=editar abre el formulario del estudio. */
  isak?: string | string[];
  /** ?aviso=sin-isak: se quiso abrir un informe sin estudio. */
  aviso?: string | string[];
  variant: "page" | "modal";
}) {
  // HU-025: consulta del consultorio de la sesión; de otro consultorio → notFound(), como inexistente.
  const tenant = await requirePageContext();
  const [consultation, pro, plans] = await Promise.all([
    getConsultation(tenant, consultationId),
    getTenantProfessional(tenant.tenantId),
    listPatientPlans(tenant, id),
  ]);
  if (!consultation || consultation.patientId !== id) notFound();

  const tz = pro.timezone;
  const { patient, appointment } = consultation;
  const patientName = patient.name ?? patient.phone;
  const age = patient.birthDate ? computeAgeYears(patient.birthDate, consultation.consultedAt, tz) : null;
  const description = [patientName, age !== null ? `${age} años` : null].filter(Boolean).join(" · ");
  const now = new Date();
  const todayKey = dayKeyInTz(now, tz);
  // "Consulta del miércoles 24/09": el día de la semana va en minúscula, en medio de la frase.
  const dayText = formatConsultationDay(consultation.consultedAt, now, tz);
  const title = `Consulta del ${dayText.charAt(0).toLowerCase()}${dayText.slice(1)}`;
  const originText = appointment
    ? `Con turno · ${appointment.service.name} · ${formatInTimeZone(appointment.startsAt, tz, "H:mm")}`
    : "Sin turno";

  const entries = consultation.evolutionEntries.map((e) => toEvolutionRow(e, tz));
  const canDelete = canDeleteConsultation({
    measurementCount: consultation.evolutionEntries.length,
    hasPrescription: consultation.prescription !== null,
    hasPlan: consultation.planId !== null,
  });

  // ── HU-004: diagnóstico y requerimiento, con las mediciones D4 (de la consulta o anteriores) ──
  const requirement = await getRequirementContextForConsultation(tenant, consultation.id);
  const m = requirement.measurements;
  const dateLabel = (d: Date) => formatInTimeZone(d, tz, "dd/MM/yyyy");
  const fromOther = (s: SourcedMeasurement | null) => s !== null && s.consultationId !== consultation.id;
  const otherDates: Partial<Record<DiagnosisSourceKey, string>> = {};
  for (const key of ["weightKg", "heightCm", "waistCm", "hipCm"] as const) {
    const source = m[key];
    if (source && fromOther(source)) otherDates[key] = dateLabel(source.recordedAt);
  }
  // HU-008 (D8): meses cumplidos a la fecha de cada medición.
  const monthsAt = (at: Date) => (patient.birthDate ? computeAgeMonths(patient.birthDate, at, tz) : null);
  const diagnosis = buildAnthropometricDiagnosis({
    sex: patient.sex,
    ageYears: requirement.ageYears,
    bodyFrame: patient.bodyFrame,
    weightKg: m.weightKg?.value ?? null,
    heightCm: m.heightCm?.value ?? null,
    waistCm: m.waistCm?.value ?? null,
    hipCm: m.hipCm?.value ?? null,
    weightAgeMonths: m.weightKg ? monthsAt(m.weightKg.recordedAt) : null,
    heightAgeMonths: m.heightCm ? monthsAt(m.heightCm.recordedAt) : null,
  });
  const measuredBodyFat = m.bodyFatPercent
    ? { percent: m.bodyFatPercent.value, dateLabel: dateLabel(m.bodyFatPercent.recordedAt) }
    : null;

  const blockingItems = getRequirementBlockingMissing({
    sex: patient.sex,
    activityLevel: patient.activityLevel,
    nutritionGoal: patient.nutritionGoal,
    hasBirthDate: patient.birthDate !== null,
    weightKg: m.weightKg?.value ?? null,
    heightCm: m.heightCm?.value ?? null,
  });
  const prescription = consultation.prescription ? toPrescriptionSnapshot(consultation.prescription) : null;
  const ctx = requirement.ctx;
  const reference =
    ctx && !prescription
      ? await getReferencePrescription(tenant, {
          patientId: id,
          consultationId: consultation.id,
          consultedAt: consultation.consultedAt,
        })
      : null;
  const calculator: CalculatorProps | null = ctx
    ? {
        ctx,
        initialDraft: initialRequirementDraft({
          ctx,
          patientActivityLevel: patient.activityLevel,
          patientNutritionGoal: patient.nutritionGoal,
          reference,
        }),
        editing: prescription !== null,
        measuredBodyFat,
        measuredBmr: m.basalMetabolicRateKcal
          ? {
              kcal: m.basalMetabolicRateKcal.value,
              dateLabel: dateLabel(m.basalMetabolicRateKcal.recordedAt),
              fromOtherConsultation: fromOther(m.basalMetabolicRateKcal),
            }
          : null,
        patientActivityLevel: patient.activityLevel,
        patientNutritionGoal: patient.nutritionGoal,
      }
    : null;

  // ── HU-006: estudio antropométrico ISAK de la consulta (una fila de EvolutionEntry con study) ──
  const isakEntry = consultation.evolutionEntries.find((e) => e.study === "ISAK") ?? null;
  let isakStudy: Parameters<typeof IsakCard>[0]["study"] = null;
  if (isakEntry) {
    const values = toIsakMeasures(isakEntry);
    const result = buildIsakStudy({
      measures: values,
      sex: patient.sex,
      ageYears: age,
      ageMonths: monthsAt(consultation.consultedAt),
    });
    const [previousEntry, report] = await Promise.all([
      getPreviousIsakStudy(tenant, { patientId: id, before: consultation.consultedAt }),
      getAnthropometricReportMeta(tenant, isakEntry.id),
    ]);
    const previousAt = previousEntry?.consultation?.consultedAt ?? null;
    const previous =
      previousEntry && previousAt
        ? {
            result: buildIsakStudy({
              measures: toIsakMeasures(previousEntry),
              sex: patient.sex,
              ageYears: patient.birthDate ? computeAgeYears(patient.birthDate, previousAt, tz) : null,
              ageMonths: monthsAt(previousAt),
            }),
            dateLabel: dateLabel(previousAt),
          }
        : null;
    isakStudy = {
      entryId: isakEntry.id,
      values,
      summary: buildIsakSummary(result, previous),
      report: {
        exists: report !== null,
        generatedAtLabel: report?.pdfGeneratedAt ? formatDateTime(report.pdfGeneratedAt, tz) : null,
      },
    };
  }
  // Precarga del alta: el peso y la talla más recientes de las mediciones comunes de la consulta.
  const commonByNewest = consultation.evolutionEntries
    .filter((e) => e.study !== "ISAK")
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const latestOf = (key: "weightKg" | "heightCm") => {
    const found = commonByNewest.find((e) => e[key] !== null)?.[key];
    return found == null ? null : Number(found);
  };
  const isakPrefill = { weightKg: latestOf("weightKg"), heightCm: latestOf("heightCm") };

  // listPatientPlans viene por createdAt desc; el sort es estable, así que cada grupo lo conserva.
  const planOptions: PlanOption[] = [...plans]
    .sort((a, b) => planStatusRank[a.status] - planStatusRank[b.status])
    .map((p) => ({ id: p.id, title: p.title, status: p.status }));

  return (
    // Acento en negro, como la ficha y el plan: globals.css, .ink-accent.
    <div className="ink-accent">
      {/* El diálogo necesita su título (Radix); el visible es el del encabezado. */}
      {variant === "modal" ? <MorphDialogTitle className="sr-only">{title}</MorphDialogTitle> : null}

      {/* En el modal, el encabezado deja lugar a la ✕. */}
      <div className={variant === "modal" ? "pr-10" : undefined}>
        <PageHeader
          title={title}
          description={description}
          back={{ href: `/pacientes/${id}?tab=consultas`, label: `Volver a ${patientName}` }}
          action={
            <>
              {appointment ? null : (
                <ConsultationDateSheet
                  mode="edit"
                  patientId={id}
                  consultationId={consultation.id}
                  todayKey={todayKey}
                  currentDayKey={dayKeyInTz(consultation.consultedAt, tz)}
                  trigger={
                    <Button type="button" variant="secondary" size="lg">
                      <CalendarDays aria-hidden />
                      Cambiar fecha
                    </Button>
                  }
                />
              )}
              <ConsultationMoreMenu
                patientId={id}
                consultationId={consultation.id}
                canDelete={canDelete}
                dayLabel={formatInTimeZone(consultation.consultedAt, tz, "dd/MM")}
              />
            </>
          }
        />
      </div>

      <p className="-mt-6 mb-6 text-callout tabular-nums text-muted-foreground">{originText}</p>

      {/* Un solo aviso amarillo, con la acción para resolverlo (HU-017c-3). */}
      {appointment && appointment.status !== "COMPLETED" ? (
        <Alert tone="warning" className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <span>{CONSULTATION_TEXT.appointmentNotCompleted}</span>
            <ButtonLink href={`/?fecha=${dayKeyInTz(appointment.startsAt, tz)}`} variant="secondary" size="sm">
              <CalendarSearch aria-hidden />
              Abrir el turno
            </ButtonLink>
          </div>
        </Alert>
      ) : null}

      {aviso === "sin-isak" ? (
        <Alert tone="info" className="mb-6">
          {ISAK_REPORT_TEXT.noStudyNotice}
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:gap-8">
        <div className="min-w-0 space-y-6">
          <ConsultationMeasurements patientId={id} consultationId={consultation.id} entries={entries} />
          <IsakCard
            patientId={id}
            consultationId={consultation.id}
            study={isakStudy}
            prefill={isakPrefill}
            startEditing={isak === "editar"}
          />
          <AnthropometricDiagnosisCard
            diagnosis={diagnosis}
            consultationDateLabel={dateLabel(consultation.consultedAt)}
            otherDates={otherDates}
            measuredBodyFat={measuredBodyFat}
          />
          {diagnosis.ageGroup === "UNDER_5" ? null : (
            <RequirementSection
              patientId={id}
              consultationId={consultation.id}
              blockingMessage={missingFormulaDataMessage(blockingItems)}
              missingSex={blockingItems.some((i) => i.key === "sex")}
              missingBirthDate={blockingItems.some((i) => i.key === "birthDate")}
              formulaValues={{
                sex: patient.sex,
                activityLevel: patient.activityLevel,
                nutritionGoal: patient.nutritionGoal,
                bodyFrame: patient.bodyFrame,
              }}
              calculator={calculator}
              prescription={prescription}
              prescriptionId={consultation.prescription?.id ?? null}
              bodyFatDateLabel={
                consultation.prescription?.bodyFatRecordedAt
                  ? dateLabel(consultation.prescription.bodyFatRecordedAt)
                  : null
              }
            />
          )}
        </div>
        <StickyAside label="Plan, motivo y notas">
          <ConsultationPlan
            patientId={id}
            consultationId={consultation.id}
            plan={consultation.plan}
            options={planOptions}
          />
          {/* HU-013 (D8): motivo del turno, de solo lectura (no se copia a las notas). */}
          {appointment?.reason ? (
            <Card title="Motivo de la reserva" description="Se edita desde el turno en el calendario.">
              <p className="whitespace-pre-wrap break-words text-body">{appointment.reason}</p>
            </Card>
          ) : null}
          <ConsultationNotes patientId={id} consultationId={consultation.id} notes={consultation.notes} />
        </StickyAside>
      </div>
    </div>
  );
}
