import { notFound } from "next/navigation";
import Link from "next/link";
import { es } from "date-fns/locale";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@nutri-bot/db";
import {
  HIDDEN_NUMBER_TEXT,
  PATIENT_SUMMARY_TEXT,
  archiveBlockedText,
  buildPatientDirectory,
  capitalizeFirst,
  classifyWhatsappJid,
  formatBirthDate,
  whatsappChatUrl,
  computeAgeYears,
  appointmentHistoryText,
  consultationRecordedItems,
  dayKeyInTz,
  formatAppointmentWhen,
  formatArchivedDate,
  formatConsultationDay,
  formatDate,
  formatDateTime,
  formatInTimeZone,
  formatPrice,
  formatShortDate,
  formatTimeAgo,
  pickConsultationForDay,
  recordedItemsText,
  weightStory,
} from "@nutri-bot/core";
import {
  getLatestFormulaMeasurements,
  getPlan,
  listLatestPrescriptions,
  listPatientConsultations,
  listPatientPlans,
  listTemplates,
  listDiaryEntries,
  getTenantProfessional,
  type LatestMeasurement,
} from "@nutri-bot/db/domain";
import { toEvolutionRow } from "@/lib/evolution-rows";
import { listServices } from "@/lib/services";
import { requirePageContext } from "@/lib/tenant-context";
import { EditPatientProvider } from "./edit-patient-sheet";
import { AppointmentsSection } from "./appointments-section";
import { ArchivedBanner } from "./archived-banner";
import { ConsultationsSection } from "./consultations-section";
import { DiarySection } from "./diary-section";
import { EvolutionSection } from "./evolution-section";
import { HistorySection } from "./history-section";
import { PatientHeader } from "./patient-header";
import { PatientTabs } from "./patient-tabs";
import { ScheduleAppointmentProvider } from "./schedule-appointment";
import { templateMeals } from "@/app/(panel)/plantillas/template-view";
import { NewPlan } from "./new-plan";
import { mainPlan, planGlance } from "./plan-glance";
import { PlansSection } from "./plans-section";
import { SummarySection } from "./summary-section";

/** null si se borró mientras se cargaba la ficha. */
const glanceOf = (plan: Awaited<ReturnType<typeof getPlan>> | undefined) => (plan ? planGlance(plan, templateMeals(plan.meals)) : null);

export type PatientRecordVariant = "page" | "modal";

/** Ficha completa del paciente (server). La usan la página `/pacientes/[id]` y el modal que la abre
 *  sobre la lista (ruta interceptada en `pacientes/(directorio)/@modal`). Con `variant="modal"` no
 *  muestra el link "← Pacientes" y el encabezado se pega arriba del diálogo, no de la página. */
export async function PatientRecord({ id, variant }: { id: string; variant: PatientRecordVariant }) {
  const ctx = await requirePageContext();
  const [pro, patient, plans, diaryEntries, measurements, consultations, prescriptions, services] =
    await Promise.all([
      getTenantProfessional(ctx.tenantId),
      // HU-025: paciente del consultorio de la sesión; uno de otro consultorio → notFound().
      prisma.patient.findUnique({
        where: { id_tenantId: { id, tenantId: ctx.tenantId } },
        include: {
          appointments: {
            where: { tenantId: ctx.tenantId },
            include: { service: true, consultation: { select: { id: true } } },
            orderBy: { startsAt: "desc" },
          },
          clinicalRecord: true,
          // R7 (017c-4): Historial necesita saber si el estudio ISAK tiene informe ("y su informe").
          evolutionEntries: {
            where: { tenantId: ctx.tenantId },
            orderBy: { recordedAt: "desc" },
            include: { anthropometricReport: { select: { id: true } } },
          },
        },
      }),
      listPatientPlans(ctx, id),
      listDiaryEntries(ctx, id),
      getLatestFormulaMeasurements(ctx, id),
      listPatientConsultations(ctx, id),
      listLatestPrescriptions(ctx, id, 1),
      listServices(ctx, { activeOnly: true }),
    ]);
  if (!patient) notFound();
  // Plantillas del consultorio del contexto (el paciente ya es de ese consultorio).
  const main = mainPlan(plans);
  const [templates, planDetails] = await Promise.all([
    listTemplates({ status: "PUBLISHED", tenantId: ctx.tenantId }),
    // Los demás también: se despliegan en la pestaña para compararlos.
    Promise.all(plans.map((p) => getPlan(ctx, p.id))),
  ]);
  const planTemplates = templates?.map((t) => ({ id: t.id, title: t.title })) ?? null;

  const tz = pro.timezone;
  const now = new Date();
  // Hoy en la zona de la profesional (no en UTC: después de las 21 hs en ART ya sería mañana).
  const todayKey = dayKeyInTz(now, tz);
  const appts = patient.appointments;
  const ageYears = patient.birthDate ? computeAgeYears(patient.birthDate, now, tz) : null;
  const record = patient.clinicalRecord;
  const riskBackground = record?.riskFlag && record.background ? record.background : null;
  const evolutionRows = patient.evolutionEntries.map((e) => toEvolutionRow(e, tz));

  // ── Resumen ──
  const todayConsultation = pickConsultationForDay(
    consultations.filter((c) => dayKeyInTz(c.consultedAt, tz) === todayKey),
  );
  // `appts` viene ordenado por startsAt desc: el próximo turno es el último de los futuros.
  const pending = appts.filter(
    (a) => (a.status === "CONFIRMED" || a.status === "AWAITING_PAYMENT") && a.startsAt >= now,
  );
  const next = pending.at(-1);
  // HU-019 (D3, T2): con turnos pendientes no se archiva; el aviso sale sin ir al servidor.
  const pendingBlockedText = next
    ? archiveBlockedText({
        name: patient.name,
        startsAt: next.startsAt,
        moreCount: pending.length - 1,
        now,
        tz,
      })
    : null;
  const last = consultations[0];
  // Plan activo más reciente; "desde" = la primera consulta que lo indicó o, si ninguna, su alta.
  const activePlan = plans
    .filter((p) => p.status === "ACTIVE")
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  const [latestPrescription] = prescriptions;
  const dated = (m: LatestMeasurement | null) =>
    m ? { value: m.value, dateLabel: formatShortDate(m.recordedAt, tz) } : null;

  const consultationRows = consultations.map((c) => ({
    id: c.id,
    dayLabel: formatConsultationDay(c.consultedAt, now, tz),
    day: formatInTimeZone(c.consultedAt, tz, "d"),
    month: formatInTimeZone(c.consultedAt, tz, "MMM", { locale: es }),
    notes: c.notes?.trim() || null,
    originLabel: c.appointment
      ? `Con turno (${c.appointment.service.name}) · ${formatInTimeZone(c.consultedAt, tz, "H:mm")}`
      : "Sin turno",
    recordedText: recordedItemsText(
      consultationRecordedItems({
        measurements: c.evolutionEntries.map((e) => toEvolutionRow(e, tz)),
        hasPrescription: c.prescription !== null,
        hasPlan: c.planId !== null,
        notes: c.notes,
      }),
      "sentence",
    ),
  }));

  // Misma fila que la lista de pacientes: iniciales, estado y la opción de «Agendar turno». Se arma como
  // activa a propósito (las archivadas muestran «Archivado» y no agendan). Sin fila = no es una persona.
  const directory = buildPatientDirectory(
    [
      {
        id: patient.id,
        name: patient.name,
        phone: patient.phone,
        whatsappJid: patient.whatsappJid,
        createdAt: patient.createdAt,
        nextAppointment:
          next && (next.status === "CONFIRMED" || next.status === "AWAITING_PAYMENT")
            ? { startsAt: next.startsAt, status: next.status }
            : null,
        lastConsultationAt: last?.consultedAt ?? null,
        lastContactAt: null,
        archivedAt: null,
      },
    ],
    now,
    tz,
  );
  const row = directory.named[0] ?? directory.unnamed[0] ?? null;
  const isPhone = classifyWhatsappJid(patient.whatsappJid) === "phone";
  const editable = {
    id: patient.id,
    name: patient.name,
    birthDate: patient.birthDate ? patient.birthDate.toISOString().slice(0, 10) : null,
    notes: patient.notes,
    sex: patient.sex,
    activityLevel: patient.activityLevel,
    nutritionGoal: patient.nutritionGoal,
    bodyFrame: patient.bodyFrame,
    background: record?.background ?? null,
    goals: record?.goals ?? null,
    riskFlag: record?.riskFlag ?? false,
  };

  const appointmentSetup =
    row && !patient.archivedAt
      ? {
          services: services.map((sv) => ({ id: sv.id, name: sv.name, durationMin: sv.durationMin })),
          tz,
          todayKey,
          patient: row,
        }
      : null;

  const diaryRows = diaryEntries.map((e) => ({
    id: e.id,
    createdAtLabel: formatDateTime(e.createdAt, tz),
    isRecent: now.getTime() - e.createdAt.getTime() < 24 * 60 * 60 * 1000,
    note: e.note,
    hasPhoto: Boolean(e.photoData),
  }));
  const diaryHasRecent = diaryRows.some((e) => e.isRecent);

  return (
    <EditPatientProvider patient={editable} todayKey={todayKey}>
      <ScheduleAppointmentProvider setup={appointmentSetup}>
      {variant === "page" ? (
        <Link
          href="/pacientes"
          className="-ml-1 inline-flex min-h-11 items-center gap-0.5 rounded-md text-callout text-primary press-none pressed:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <ChevronLeft className="size-4" strokeWidth={2} aria-hidden />
          Pacientes
        </Link>
      ) : null}

      <PatientTabs
        header={
          <>
            {patient.archivedAt ? (
              <ArchivedBanner patientId={patient.id} archivedLabel={formatArchivedDate(patient.archivedAt, tz)} />
            ) : null}
            <PatientHeader
              patientId={patient.id}
              name={patient.name}
              initials={row?.initials ?? ""}
              stage={row?.stage ?? null}
              ageYears={ageYears}
              phoneLabel={isPhone ? (row?.phoneLabel ?? null) : null}
              contactLabel={(isPhone ? row?.phoneLabel : null) ?? HIDDEN_NUMBER_TEXT}
              riskBackground={riskBackground}
              archived={patient.archivedAt !== null}
              className={variant === "modal" ? undefined : "mt-2"}
              inDialog={variant === "modal"}
              actions={{
                pendingBlockedText,
                chatUrl: whatsappChatUrl({
                  whatsappJid: patient.whatsappJid,
                  phone: patient.phone,
                }),
                todayKey,
                todayConsultationId: todayConsultation?.id ?? null,
              }}
            />
          </>
        }
        variant={variant}
        actions={{ planes: plans.length > 0 ? <NewPlan patientId={patient.id} templates={planTemplates} /> : null }}
        consultationCount={consultations.length}
        diaryHasRecent={diaryHasRecent}
        panels={{
          resumen: (
            <SummarySection
              patientId={patient.id}
              nextAppointment={
                next
                  ? {
                      whenLabel: formatAppointmentWhen(next.startsAt, now, tz),
                      serviceName: next.service.name,
                      awaitingPayment: next.status === "AWAITING_PAYMENT",
                      dayKey: dayKeyInTz(next.startsAt, tz),
                    }
                  : null
              }
              lastConsultation={
                last
                  ? {
                      id: last.id,
                      whenLabel: `${capitalizeFirst(formatTimeAgo(last.consultedAt, now, tz))} · ${formatShortDate(last.consultedAt, tz)}`,
                      recordedText: recordedItemsText(
                        consultationRecordedItems({
                          measurements: last.evolutionEntries.map((e) => toEvolutionRow(e, tz)),
                          hasPrescription: last.prescription !== null,
                          hasPlan: last.planId !== null,
                          notes: last.notes,
                        }),
                        "short",
                      ),
                    }
                  : null
              }
              activePlan={
                activePlan
                  ? {
                      id: activePlan.id,
                      title: activePlan.title,
                      sinceLabel: `desde el ${formatShortDate(activePlan.consultations[0]?.consultedAt ?? activePlan.createdAt, tz)}`,
                    }
                  : null
              }
              weights={weightStory(
                patient.evolutionEntries.map((e) => ({
                  weightKg: e.weightKg !== null ? Number(e.weightKg) : null,
                  recordedAt: e.recordedAt,
                })),
                consultations,
                now,
                tz,
              )}
              data={{
                ageYears,
                birthDateLabel: patient.birthDate ? formatBirthDate(patient.birthDate) : null,
                values: {
                  sex: patient.sex,
                  activityLevel: patient.activityLevel,
                  nutritionGoal: patient.nutritionGoal,
                  bodyFrame: patient.bodyFrame,
                },
                background: record?.background ?? null,
                goals: record?.goals ?? null,
                riskFlag: record?.riskFlag ?? false,
                weight: dated(measurements.weightKg),
                height: dated(measurements.heightCm),
                bodyFat: dated(measurements.bodyFatPercent),
                prescription: latestPrescription
                  ? {
                      kcal: latestPrescription.prescribedVctKcal,
                      proteinG: latestPrescription.proteinG,
                      fatG: latestPrescription.fatG,
                      carbG: latestPrescription.carbG,
                      dateLabel: formatShortDate(latestPrescription.consultation.consultedAt, tz),
                    }
                  : null,
              }}
            />
          ),
          consultas: (
            <ConsultationsSection patientId={patient.id} todayKey={todayKey} consultations={consultationRows} />
          ),
          planes: (
            <PlansSection
              patientId={patient.id}
              plans={plans.map((p, i) => ({
                id: p.id,
                title: p.title,
                status: p.status,
                updatedLabel: dayKeyInTz(p.updatedAt, tz) === todayKey ? "actualizado hoy" : `actualizado el ${formatDate(p.updatedAt, tz)}`,
                consultationLabel: p.consultations[0]
                  ? `Indicado en la consulta del ${formatInTimeZone(p.consultations[0].consultedAt, tz, "dd/MM")}`
                  : null,
                notes: p.notes,
                glance: glanceOf(planDetails[i]),
              }))}
              mainId={main?.id ?? null}
              templates={planTemplates}
            />
          ),
          historial: (
            <HistorySection
              diaryHasRecent={diaryHasRecent}
              panels={{
                medidas: <EvolutionSection patientId={patient.id} entries={evolutionRows} todayKey={todayKey} />,
                turnos: (
                  <AppointmentsSection
                    summary={appointmentHistoryText(appts, now)}
                    appointments={appts.map((a) => ({
                      id: a.id,
                      whenLabel: formatAppointmentWhen(a.startsAt, now, tz),
                      serviceName: a.service.name,
                      priceLabel: formatPrice(a.priceSnapshot.toString(), pro.currency),
                      status: a.status,
                      consultationHref: a.consultation
                        ? `/pacientes/${patient.id}/consultas/${a.consultation.id}`
                        : null,
                      reason: a.reason,
                    }))}
                  />
                ),
                diario: <DiarySection entries={diaryRows} />,
              }}
            />
          ),
        }}
      />
      </ScheduleAppointmentProvider>
    </EditPatientProvider>
  );
}
