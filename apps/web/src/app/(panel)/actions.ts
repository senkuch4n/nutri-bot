"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@nutri-bot/db";
import {
  AGENDA_TEXT,
  PATIENT_ARCHIVE_TEXT,
  PHONE_INPUT_TEXT,
  buildPatientDirectory,
  classifyWhatsappJid,
  computeAgeYears,
  isValidDayKey,
  parsePhoneInput,
  patientDisplayName,
  reminderSummaryText,
  validateBookingReasonInput,
  type PatientDirectoryInput,
  type PatientDirectoryRow,
} from "@nutri-bot/core";
import {
  cancelAppointment,
  createAppointment,
  InvalidBookingReasonError,
  setAppointmentStatus,
  SlotUnavailableError,
  updateAppointmentReason,
} from "@/lib/appointments";
import { findOrCreatePatient, phoneToJid } from "@/lib/patients";
import {
  enqueueReminderNow,
  getAppointmentReminderStatus,
  getRescheduleSlots,
  getTenantProfessional,
  rescheduleAppointment,
  RescheduleError,
  type RescheduleErrorCode,
} from "@nutri-bot/db/domain";
import { requireTenantContext } from "@/lib/tenant-context";

export type ActionResult = { ok: boolean; error?: string };

export type CreateAppointmentResult = ActionResult & {
  /** Solo cuando se pidió una paciente nueva con un número que ya es de otra (Q10). */
  /** HU-019 (D7): `archived` = esa paciente está archivada; elegirla y guardar el turno la desarchiva. */
  existingPatient?: { id: string; name: string | null; label: string; archived: boolean }; // label = patientDisplayName
};

const T = AGENDA_TEXT.create;

const createSchema = z.object({
  patientId: z.string().trim().optional(),
  patientName: z.string().optional(),
  patientPhone: z.string().optional(),
  serviceId: z.string({ required_error: T.serviceRequired }).trim().min(1, T.serviceRequired),
  startsAt: z.string({ required_error: T.chooseTime }).datetime({ message: T.chooseTime }),
  /** HU-013: tope grueso contra payloads enormes; la regla real es validateBookingReasonInput. */
  reason: z.string().max(5000).optional(),
});

/**
 * HU-017b-1 (SDD 4.6). Paciente existente (`patientId`): no se llama a findOrCreatePatient ni se
 * escribe Patient (no se toca el nombre: D4a). Paciente nueva (`patientName` + `patientPhone` en
 * formato libre): si el número ya es de otra paciente, se devuelve `existingPatient` sin crear nada (Q10).
 */
export async function createAppointmentAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<CreateAppointmentResult> {
  const parsed = createSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }
  const r = validateBookingReasonInput(parsed.data.reason);
  if (!r.ok) return { ok: false, error: r.error };

  try {
    // HU-025: el consultorio sale de la sesión; un tenantId/agendaId del formulario se ignora.
    const ctx = await requireTenantContext("write");
    const { tenantId } = ctx;
    let patientId: string;
    if (parsed.data.patientId) {
      const existing = await prisma.patient.findUnique({
        where: { id: parsed.data.patientId, tenantId },
        select: { id: true, whatsappJid: true },
      });
      if (!existing || classifyWhatsappJid(existing.whatsappJid) === "not_person") {
        return { ok: false, error: T.patientGone };
      }
      patientId = existing.id;
    } else {
      const name = (parsed.data.patientName ?? "").trim();
      if (name.length < 2) return { ok: false, error: T.nameRequired };
      const phone = parsePhoneInput(parsed.data.patientPhone ?? "");
      if (!phone.ok) return { ok: false, error: PHONE_INPUT_TEXT[phone.error] };
      const taken = await prisma.patient.findUnique({
        where: { tenantId_whatsappJid: { tenantId, whatsappJid: phoneToJid(phone.digits) } },
        select: { id: true, name: true, phone: true, whatsappJid: true, archivedAt: true },
      });
      if (taken) {
        const label = patientDisplayName(taken);
        const archived = taken.archivedAt !== null;
        return {
          ok: false,
          error: archived ? PATIENT_ARCHIVE_TEXT.phoneTakenArchived(label) : T.existing(label),
          existingPatient: { id: taken.id, name: taken.name?.trim() || null, label, archived },
        };
      }
      const service = await prisma.service.findUnique({
        where: { id: parsed.data.serviceId, tenantId },
        select: { id: true },
      });
      if (!service) return { ok: false, error: T.genericError };
      try {
        const created = await findOrCreatePatient(ctx, { phone: phone.digits, name });
        patientId = created.id;
      } catch (err) {
        if ((err as { code?: string } | null)?.code === "P2002") {
          return { ok: false, error: "Ese número ya está registrado" };
        }
        throw err;
      }
    }

    await createAppointment(ctx, {
      patientId,
      serviceId: parsed.data.serviceId,
      startsAt: new Date(parsed.data.startsAt),
      createdBy: "PROFESSIONAL",
      reason: r.reason,
    });
  } catch (err) {
    if (err instanceof InvalidBookingReasonError) return { ok: false, error: err.message };
    if (err instanceof SlotUnavailableError) return { ok: false, error: T.slotGone };
    return { ok: false, error: T.genericError };
  }

  revalidatePath("/");
  revalidatePath("/turnos"); // HU-021
  // HU-019 (T4): crear el turno desarchiva a la paciente; la lista tiene que mostrarla de nuevo.
  revalidatePath("/pacientes");
  return { ok: true };
}

/** Pacientes para el buscador de "Nuevo turno" (lectura; Q7). Solo contactos persona, con nombre
 *  primero (orden de buildPatientDirectory) y después los sin nombre. statusLine = próximo turno o
 *  última consulta (sin ConversationState: no hace falta acá). */
export type AppointmentPatientOption = Pick<
  PatientDirectoryRow,
  "id" | "name" | "contactKind" | "phoneLabel" | "phoneDigits" | "searchName" | "statusLine" | "stage" | "initials"
> & {
  /** Con el teléfono, distingue a dos con el mismo nombre. null sin fecha de nacimiento. */
  ageYears: number | null;
  /** Última actividad (ISO): el último turno ya pasado (no cancelado) o el alta, el más nuevo. Ordena
   *  "Recientes". Opcional: las opciones armadas a mano (paciente ya elegida) no la necesitan. */
  recentAt?: string;
};

export async function listAppointmentPatientsAction(): Promise<AppointmentPatientOption[]> {
  const { tenantId } = await requireTenantContext("read");
  const now = new Date();
  const [pro, patients, lastVisits, lastConsultations] = await Promise.all([
    getTenantProfessional(tenantId),
    prisma.patient.findMany({
      // HU-019 (T8): solo activas; core además descarta archivadas.
      where: { tenantId, archivedAt: null },
      select: {
        id: true,
        name: true,
        phone: true,
        whatsappJid: true,
        createdAt: true,
        archivedAt: true,
        birthDate: true,
        appointments: {
          where: { tenantId, status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] }, startsAt: { gte: now } },
          orderBy: { startsAt: "asc" },
          take: 1,
          select: { startsAt: true, status: true },
        },
      },
    }),
    prisma.appointment.groupBy({
      by: ["patientId"],
      where: { tenantId, patient: { tenantId }, startsAt: { lt: now }, status: { not: "CANCELLED" } },
      _max: { startsAt: true },
    }),
    prisma.consultation.groupBy({
      by: ["patientId"],
      where: { tenantId, patient: { tenantId, archivedAt: null } },
      _max: { consultedAt: true },
    }),
  ]);
  const lastConsultationById = new Map(lastConsultations.map((c) => [c.patientId, c._max.consultedAt]));
  const ageById = new Map(patients.map((p) => [p.id, p.birthDate ? computeAgeYears(p.birthDate, now, pro.timezone) : null]));
  const lastVisitById = new Map(lastVisits.map((v) => [v.patientId, v._max.startsAt]));
  const recentAtById = new Map(
    patients.map((p) => {
      const visit = lastVisitById.get(p.id);
      const latest = visit && visit > p.createdAt ? visit : p.createdAt;
      return [p.id, latest.toISOString()];
    }),
  );
  const inputs: PatientDirectoryInput[] = patients.map((p) => {
    const next = p.appointments[0];
    return {
      id: p.id,
      name: p.name,
      phone: p.phone,
      whatsappJid: p.whatsappJid,
      createdAt: p.createdAt,
      nextAppointment:
        next && (next.status === "CONFIRMED" || next.status === "AWAITING_PAYMENT")
          ? { startsAt: next.startsAt, status: next.status }
          : null,
      lastConsultationAt: lastConsultationById.get(p.id) ?? null,
      lastContactAt: null,
      archivedAt: p.archivedAt,
    };
  });
  const { named, unnamed } = buildPatientDirectory(inputs, now, pro.timezone);
  return [...named, ...unnamed].map((row) => ({
    id: row.id,
    name: row.name,
    contactKind: row.contactKind,
    phoneLabel: row.phoneLabel,
    phoneDigits: row.phoneDigits,
    searchName: row.searchName,
    statusLine: row.statusLine,
    stage: row.stage,
    initials: row.initials,
    ageYears: ageById.get(row.id) ?? null,
    recentAt: recentAtById.get(row.id)!,
  }));
}

export async function cancelAppointmentAction(id: string, reason?: string): Promise<ActionResult> {
  try {
    await cancelAppointment(await requireTenantContext("write"), { id, by: "PROFESSIONAL", reason });
  } catch {
    return { ok: false, error: "No se pudo cancelar el turno." };
  }
  revalidatePath("/");
  revalidatePath("/turnos"); // HU-021
  return { ok: true };
}

/**
 * HU-014 (D8): recordatorio manual, independiente de los automáticos. `already_pending` = freno a
 * doble clic (ya hay uno manual sin enviar).
 */
export async function sendReminderNowAction(
  id: string,
): Promise<ActionResult & { result?: "queued" | "already_pending" }> {
  let result: Awaited<ReturnType<typeof enqueueReminderNow>>;
  try {
    result = await enqueueReminderNow(await requireTenantContext("write"), id);
  } catch {
    return { ok: false, error: "No se pudo encolar el recordatorio." };
  }
  if (result === "not_applicable") {
    return { ok: false, error: "Solo se puede mandar a un turno confirmado que todavía no pasó." };
  }
  revalidatePath("/avisos");
  return { ok: true, result };
}

/** HU-014 (D8): línea de estado de los recordatorios del turno (solo lectura). */
export async function getAppointmentRemindersAction(
  id: string,
): Promise<{ ok: true; text: string } | { ok: false }> {
  try {
    const ctx = await requireTenantContext("read");
    return { ok: true, text: reminderSummaryText(await getAppointmentReminderStatus(ctx, id)) };
  } catch {
    return { ok: false };
  }
}

/**
 * Cambia el estado del turno. La consulta del turno (HU-003) la crea o la quita el dominio
 * (`setAppointmentStatus`), no esta action.
 */
export async function setStatusAction(
  id: string,
  status: "COMPLETED" | "NO_SHOW" | "CONFIRMED",
): Promise<ActionResult & { consultation?: { id: string; created: boolean } | null }> {
  let result: Awaited<ReturnType<typeof setAppointmentStatus>>;
  try {
    result = await setAppointmentStatus(await requireTenantContext("write"), { id, status });
  } catch {
    return { ok: false, error: "No se pudo actualizar el turno." };
  }
  revalidatePath("/");
  revalidatePath("/turnos"); // HU-021
  if (result.consultation || result.removedEmptyConsultation) {
    revalidatePath(`/pacientes/${result.appointment.patientId}`);
  }
  return { ok: true, consultation: result.consultation };
}

const reasonSchema = z.object({ id: z.string().min(1), reason: z.string().max(5000) });

/** HU-013 (D5): editar el motivo desde el detalle del turno. No avisa al paciente. */
export async function saveAppointmentReasonAction(
  id: string,
  reason: string,
): Promise<ActionResult & { reason?: string | null }> {
  const parsed = reasonSchema.safeParse({ id, reason });
  if (!parsed.success) return { ok: false, error: "No se pudo guardar el motivo." };
  const r = validateBookingReasonInput(parsed.data.reason);
  if (!r.ok) return { ok: false, error: r.error };

  let updated: Awaited<ReturnType<typeof updateAppointmentReason>>;
  try {
    updated = await updateAppointmentReason(await requireTenantContext("write"), { id: parsed.data.id, reason: r.reason });
  } catch {
    return { ok: false, error: "No se pudo guardar el motivo." };
  }
  revalidatePath("/");
  revalidatePath("/turnos"); // HU-021
  revalidatePath(`/pacientes/${updated.patientId}`, "layout");
  return { ok: true, reason: updated.reason };
}

// ── HU-022: reprogramar un turno ─────────────────────────────────────────────────────────────

const RESCHEDULE_ERROR_TEXT: Record<RescheduleErrorCode, string> = {
  SLOT_TAKEN: "Ese horario ya no está libre. Elegí otro.",
  NOT_RESCHEDULABLE: "Este turno ya no se puede reprogramar.",
  SAME_TIME: "El turno ya está en ese horario.",
};

/**
 * HU-022 (S3): inicios libres del día `dayKey` ("yyyy-MM-dd" en la zona de la profesional) para
 * reprogramar el turno, en ISO y ordenados. Un turno que no se puede reprogramar devuelve `[]`.
 */
export async function getRescheduleSlotsAction(
  appointmentId: string,
  dayKey: string,
): Promise<{ ok: true; slots: string[] } | { ok: false; error: string }> {
  if (!appointmentId || !isValidDayKey(dayKey)) return { ok: false, error: "Elegí un día válido." };
  try {
    const slots = await getRescheduleSlots(await requireTenantContext("read"), { appointmentId, dayKey });
    return {
      ok: true,
      slots: [...slots].sort((a, b) => a.getTime() - b.getTime()).map((d) => d.toISOString()),
    };
  } catch {
    return { ok: false, error: "No se pudieron cargar los horarios. Probá de nuevo." };
  }
}

const rescheduleSchema = z.object({ id: z.string().min(1), startsAt: z.string().datetime() });

/**
 * HU-022 (S4–S7): cambia el día y la hora del turno. El dominio revalida el horario (no se confía en
 * el cliente), reinicia recordatorios y confirmación y avisa a la paciente por WhatsApp.
 */
export async function rescheduleAppointmentAction(
  appointmentId: string,
  startsAtISO: string,
): Promise<{ ok: true; start: string; end: string } | { ok: false; error: string }> {
  const parsed = rescheduleSchema.safeParse({ id: appointmentId, startsAt: startsAtISO });
  if (!parsed.success) return { ok: false, error: "Elegí un horario válido." };

  let updated: Awaited<ReturnType<typeof rescheduleAppointment>>;
  try {
    updated = await rescheduleAppointment(await requireTenantContext("write"), {
      id: parsed.data.id,
      startsAt: new Date(parsed.data.startsAt),
    });
  } catch (err) {
    if (err instanceof RescheduleError) return { ok: false, error: RESCHEDULE_ERROR_TEXT[err.code] };
    return { ok: false, error: "No se pudo reprogramar el turno. Probá de nuevo." };
  }
  revalidatePath("/");
  revalidatePath("/turnos");
  revalidatePath("/avisos"); // recordatorios borrados/renombrados y el aviso encolado
  revalidatePath(`/pacientes/${updated.patientId}`, "layout");
  return { ok: true, start: updated.startsAt.toISOString(), end: updated.endsAt.toISOString() };
}
