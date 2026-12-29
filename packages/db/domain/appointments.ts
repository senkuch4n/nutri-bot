import { computeDepositAmount, isConsultationEmpty, messages, validateBookingReasonInput } from "@nutri-bot/core";
import { Prisma, prisma, type Actor, type Appointment, type AppointmentStatus } from "../index";
import { checkSlotAvailable, canRescheduleAppointment } from "./availability";
import { bindAppointmentConversationState } from "./conversationState";
import { lockTenantScheduling, resolveTenantSchedulingContext, type TenantRef } from "./tenantScope";
import { enqueueMessage } from "./outbox";
import { lockAppointmentForPayment } from "./payments";
import { PREVIOUS_SCHEDULE_KEY_PREFIX } from "./reminders";

export class SlotUnavailableError extends Error {
  constructor() {
    super("El horario elegido ya no está disponible.");
    this.name = "SlotUnavailableError";
  }
}

/** HU-013: motivo inválido (más de 500 caracteres). `message` es el texto para el panel. */
export class InvalidBookingReasonError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidBookingReasonError";
  }
}

/**
 * HU-022: no se pudo reprogramar. `NOT_RESCHEDULABLE`: el turno no existe, no está CONFIRMED ni
 * AWAITING_PAYMENT, o ya empezó (S5). `SLOT_TAKEN`: el horario nuevo no está libre (S4).
 * `SAME_TIME`: el turno ya está en ese horario. El panel traduce el código a su texto.
 */
export type RescheduleErrorCode = "NOT_RESCHEDULABLE" | "SLOT_TAKEN" | "SAME_TIME";

export class RescheduleError extends Error {
  constructor(readonly code: RescheduleErrorCode) {
    super(`No se pudo reprogramar el turno (${code}).`);
    this.name = "RescheduleError";
  }
}

/** La profesional pidió cancelar y no se canceló nada: el turno cambió mientras tanto (se confirmó o ya estaba cancelado). */
export class AppointmentNotCancelledError extends Error {
  readonly code = "APPOINTMENT_NOT_CANCELLED";
  /** `status`: cómo estaba el turno (CANCELLED = ya lo habían cancelado). */
  constructor(readonly status: AppointmentStatus) {
    super("El turno cambió y no se canceló.");
    this.name = "AppointmentNotCancelledError";
  }
}

/** HU-019: desarchiva a la paciente dentro de una transacción (no-op si está activa). */
function unarchiveInTx(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
  return tx.patient.updateMany({
    where: { id: patientId, tenantId, archivedAt: { not: null } },
    data: { archivedAt: null },
  });
}

/** Crea un turno confirmado, revalidando el horario, y encola la confirmación. */
export async function createAppointment(t: TenantRef, params: {
  patientId: string;
  serviceId: string;
  startsAt: Date;
  createdBy: Actor;
  /** false cuando el bot ya respondió la confirmación en vivo. */
  notifyPatient?: boolean;
  /** HU-013: motivo de consulta. Se normaliza con validateBookingReasonInput; "" → null.
   *  Si supera 500 → InvalidBookingReasonError ANTES de leer o escribir nada. */
  reason?: string | null;
  /** HU-013, SOLO pruebas: destino de la alerta de turno nuevo. undefined = Professional.phoneJid
   *  (como hoy); null = sin alerta. El bot pasa `opts.alertJid` (undefined en producción). */
  professionalAlertJid?: string | null;
}) {
  const r = validateBookingReasonInput(params.reason);
  if (!r.ok) throw new InvalidBookingReasonError(r.error);

  const { appointment, pro, service, patient, awaitingPayment, scope } = await prisma.$transaction(async (tx) => {
    // Lock of the tenant's primary-agenda Professional, shared with rescheduling and patient archival
    // (for the original installation it is the same Professional(1) row as before).
    await lockTenantScheduling(tx, t.tenantId);
    const { scope, professional: pro } = await resolveTenantSchedulingContext(tx, t.tenantId);
    const [service, patient] = await Promise.all([
      tx.service.findUnique({ where: { id: params.serviceId, tenantId: scope.tenantId } }),
      tx.patient.findUnique({ where: { id: params.patientId, tenantId: scope.tenantId } }),
    ]);
    if (!patient) throw new Error("La paciente no pertenece al consultorio.");
    if (!service) throw new Error("El servicio no pertenece al consultorio.");

    const endsAt = new Date(params.startsAt.getTime() + service.durationMin * 60_000);
    const awaitingPayment = params.createdBy === "PATIENT" && service.requiresDeposit;
    if (awaitingPayment && (!service.depositKind || service.depositValue == null ||
      computeDepositAmount(Number(service.price), service.depositKind, Number(service.depositValue)) <= 0)) {
      throw new Error("El servicio no tiene una seña válida configurada.");
    }
    const ok = await checkSlotAvailable(t, { serviceId: params.serviceId, startsAt: params.startsAt }, tx);
    if (!ok) throw new SlotUnavailableError();

    const created = await tx.appointment.create({
      data: {
        ...scope,
        patientId: params.patientId,
        serviceId: params.serviceId,
        startsAt: params.startsAt,
        endsAt,
        status: awaitingPayment ? "AWAITING_PAYMENT" : "CONFIRMED",
        // HU-014 (D5): reserva en firme. Con seña se sella al aprobarse el pago (payments.ts).
        bookedAt: awaitingPayment ? null : new Date(),
        createdBy: params.createdBy,
        priceSnapshot: service.price,
        needsGoogleSync: !awaitingPayment,
        reason: r.reason,
      },
    });
    // HU-019 (T4, D7): reservar desarchiva a la paciente (panel y bot, con o sin seña).
    await unarchiveInTx(tx, scope.tenantId, params.patientId);
    return { appointment: created, pro, service, patient, awaitingPayment, scope };
  });

  if (!awaitingPayment && params.notifyPatient !== false) {
    await enqueueMessage(t, {
      toJid: patient.whatsappJid,
      kind: "CONFIRMATION",
      appointmentId: appointment.id,
      body: messages.bookingConfirmed({
        serviceName: service.name,
        startsAt: appointment.startsAt,
        tz: pro.timezone,
      }),
    });
  }

  // Aviso a la profesional cuando el turno lo saca el paciente.
  const alertJid =
    params.professionalAlertJid !== undefined ? params.professionalAlertJid : pro.phoneJid;
  if (!awaitingPayment && params.createdBy === "PATIENT" && alertJid) {
    await enqueueMessage(t, {
      toJid: alertJid,
      kind: "PROFESSIONAL_ALERT",
      // Sin appointmentId: puede haber varias alertas para un mismo turno.
      body: messages.professionalNewBookingAlert({
        patientName: patient.name,
        patientPhone: patient.phone,
        serviceName: service.name,
        startsAt: appointment.startsAt,
        tz: pro.timezone,
        reason: appointment.reason,
      }),
    });
  }

  return appointment;
}

/**
 * HU-013 (D5): la profesional edita el motivo desde el detalle del turno. Cualquier estado.
 * Valida y normaliza con validateBookingReasonInput (inválido → InvalidBookingReasonError sin
 * escribir). Actualiza SOLO `reason`: no toca `needsGoogleSync` (el motivo no va a Google), no
 * encola mensajes, no toca la consulta.
 */
export async function updateAppointmentReason(t: TenantRef, params: {
  id: string;
  reason: string | null;
}): Promise<{ id: string; patientId: string; reason: string | null }> {
  const r = validateBookingReasonInput(params.reason);
  if (!r.ok) throw new InvalidBookingReasonError(r.error);
  const { scope } = await resolveTenantSchedulingContext(prisma, t.tenantId);
  return prisma.appointment.update({
    where: { id: params.id, ...scope },
    data: { reason: r.reason },
    select: { id: true, patientId: true, reason: true },
  });
}

/** HU-022: mensajes que llevan el horario del turno y se vuelven a mandar para el horario nuevo. */
const SCHEDULE_MESSAGE_KINDS = ["REMINDER", "CONFIRMATION_REQUEST"] as const;

/**
 * HU-022: la profesional cambia el día y la hora de un turno desde el panel (S3–S7). En una
 * transacción con el mismo lock que la reserva:
 * - solo CONFIRMED o AWAITING_PAYMENT que todavía no empezó (S5);
 * - revalida el horario nuevo excluyendo el propio turno (S4); ocupado → SLOT_TAKEN sin cambios;
 * - conserva la duración, marca needsGoogleSync y reinicia la confirmación de asistencia (S6);
 *   un CONFIRMED sella `bookedAt` = ahora, así no salen recordatorios cuyo momento ya pasó (D5 de
 *   HU-014); un AWAITING_PAYMENT lo sigue sellando el pago;
 * - borra los REMINDER / CONFIRMATION_REQUEST pendientes (tienen el horario viejo en el texto) y
 *   renombra los ya enviados a `prev:<inicio viejo>:<id>:<clave>`, que enqueueServiceReminders
 *   ignora: los recordatorios y la confirmación vuelven a salir para el horario nuevo;
 * - si la paciente quedó respondiendo la confirmación de ESTE turno, esa conversación vuelve a DORMANT.
 * Después encola el aviso a la paciente (AD_HOC, S7). Consumidor: web (rescheduleAppointmentAction).
 */
export async function rescheduleAppointment(t: TenantRef, params: {
  id: string;
  startsAt: Date;
  now?: Date;
}): Promise<Appointment> {
  const now = params.now ?? new Date();

  const { appointment, patientJid, serviceName, pro } = await prisma.$transaction(async (tx) => {
    // Mismo lock que createAppointment: dos escrituras de agenda no se cruzan.
    await lockTenantScheduling(tx, t.tenantId);
    const state = await bindAppointmentConversationState(tx, t.tenantId);
    const { scope, professional: pro } = state;
    const prev = await tx.appointment.findUnique({
      where: { id: params.id, ...scope },
      include: { patient: true, service: true },
    });
    if (!prev || !canRescheduleAppointment(prev, now)) throw new RescheduleError("NOT_RESCHEDULABLE");
    if (prev.startsAt.getTime() === params.startsAt.getTime()) throw new RescheduleError("SAME_TIME");

    const ok = await checkSlotAvailable(
      t,
      { serviceId: prev.serviceId, startsAt: params.startsAt, excludeAppointmentId: prev.id, now },
      tx,
    );
    if (!ok) throw new RescheduleError("SLOT_TAKEN");

    await tx.outboundMessage.deleteMany({
      where: { appointmentId: prev.id, kind: { in: [...SCHEDULE_MESSAGE_KINDS] }, status: "PENDING" },
    });
    const sent = await tx.outboundMessage.findMany({
      where: {
        appointmentId: prev.id,
        kind: { in: [...SCHEDULE_MESSAGE_KINDS] },
        status: { not: "PENDING" },
        NOT: { dedupeKey: { startsWith: PREVIOUS_SCHEDULE_KEY_PREFIX } },
      },
      select: { id: true, dedupeKey: true },
    });
    // El id evita chocar con la unicidad (appointmentId, kind, dedupeKey) si el turno vuelve a un
    // horario que ya tuvo.
    const oldIso = prev.startsAt.toISOString();
    for (const m of sent) {
      await tx.outboundMessage.update({
        where: { id: m.id },
        data: { dedupeKey: `${PREVIOUS_SCHEDULE_KEY_PREFIX}${oldIso}:${m.id}:${m.dedupeKey}` },
      });
    }

    const durationMs = prev.endsAt.getTime() - prev.startsAt.getTime();
    const appointment = await tx.appointment.update({
      where: { id: prev.id },
      data: {
        startsAt: params.startsAt,
        endsAt: new Date(params.startsAt.getTime() + durationMs),
        needsGoogleSync: true,
        confirmationRequestedAt: null,
        confirmationRespondedAt: null,
        confirmationResponse: null,
        ...(prev.status === "CONFIRMED" ? { bookedAt: now } : {}),
      },
    });

    // Un "sí"/"no" atrasado no tiene que responder por el horario nuevo.
    await state.resetRescheduledAttendance(prev.patient.whatsappJid, prev.id);

    return { appointment, patientJid: prev.patient.whatsappJid, serviceName: prev.service.name, pro };
  });

  await enqueueMessage(t, {
    toJid: patientJid,
    kind: "AD_HOC",
    appointmentId: appointment.id,
    // Un aviso por reprogramación (la unicidad incluye appointmentId + kind + dedupeKey).
    dedupeKey: `reschedule:${now.toISOString()}`,
    body: messages.rescheduledNotice({ serviceName, startsAt: appointment.startsAt, tz: pro.timezone }),
  });

  return appointment;
}

export async function cancelAppointment(t: TenantRef, params: {
  id: string;
  by: Actor;
  reason?: string;
  /** false cuando el bot ya respondió la cancelación en vivo. */
  notifyPatient?: boolean;
  /** Lo que veía quien cancela: si el turno ya no espera la seña (se confirmó), no se cancela. */
  expectedStatus?: "AWAITING_PAYMENT";
}) {
  const { appt, updated, pro, scope } = await prisma.$transaction(async (tx) => {
    const state = await bindAppointmentConversationState(tx, t.tenantId);
    const { scope, professional: pro } = state;
    const where = { id: params.id, ...scope };
    const read = () => tx.appointment.findUniqueOrThrow({ where, include: { patient: true, service: true } });
    let appt = await read();
    if (appt.patient.tenantId !== scope.tenantId || appt.service.tenantId !== scope.tenantId) {
      throw new Error("La paciente o el servicio no pertenece al consultorio del turno.");
    }
    const expected = params.expectedStatus ?? appt.status;
    // La seña puede estar aprobándose: con los pagos y el turno bloqueados se vuelve a leer el estado.
    if (params.by === "PROFESSIONAL" && appt.status === "AWAITING_PAYMENT") {
      await lockAppointmentForPayment(tx, t, params.id);
      appt = await read();
    }
    // Un turno que espera la seña solo lo cancela la profesional.
    const cancellable = appt.status === "CONFIRMED" || (appt.status === "AWAITING_PAYMENT" && params.by === "PROFESSIONAL");
    if (!cancellable || appt.status !== expected) return { appt, updated: null, pro, scope };

    const updated = await tx.appointment.update({
      where: { ...where, status: appt.status, patientId: appt.patientId, serviceId: appt.serviceId },
      data: cancellationData(params.by, params.reason),
    });
    if (appt.status === "AWAITING_PAYMENT") {
      // Cierra el cobro abierto, como el vencimiento. Si igual se paga, el webhook lo registra como aprobado.
      await tx.payment.updateMany({
        where: { appointmentId: appt.id, status: "PENDING", appointment: { tenantId: scope.tenantId } },
        data: { status: "CANCELLED" },
      });
    }
    await state.deleteCancelledAppointmentState(appt.patient.whatsappJid, appt.id);
    return { appt, updated, pro, scope };
  });
  if (!updated) {
    if (params.by === "PROFESSIONAL") throw new AppointmentNotCancelledError(appt.status);
    return appt;
  }

  if (params.by === "PROFESSIONAL" && params.notifyPatient !== false) {
    await enqueueMessage(t, {
      toJid: appt.patient.whatsappJid,
      kind: "CANCELLATION",
      appointmentId: appt.id,
      body: messages.cancelDone({
        serviceName: appt.service.name,
        startsAt: appt.startsAt,
        tz: pro.timezone,
      }),
    });
  } else {
    await notifyProfessionalOfCancellation(appt, pro, scope.tenantId);
  }

  return updated;
}

function cancellationData(by: Actor, reason?: string) {
  return { status: "CANCELLED" as const, cancelledBy: by, cancelReason: reason ?? null, needsGoogleSync: true };
}

async function notifyProfessionalOfCancellation(
  appt: { patient: { name: string | null; phone: string }; service: { name: string }; startsAt: Date },
  pro: { phoneJid: string | null; timezone: string },
  tenantId: string,
) {
  if (!pro.phoneJid) return;
  await enqueueMessage({ tenantId }, {
    toJid: pro.phoneJid,
    kind: "PROFESSIONAL_ALERT",
    body: messages.professionalCancelAlert({
      patientName: appt.patient.name,
      patientPhone: appt.patient.phone,
      serviceName: appt.service.name,
      startsAt: appt.startsAt,
      tz: pro.timezone,
    }),
  });
}

/** The conversation supplies a candidate ID only; the sender and live request authorize the write. */
export async function respondToAppointmentAttendance(t: TenantRef, params: {
  id: string;
  whatsappJid: string;
  attending: boolean | null;
  now: Date;
  promptUpdatedAt: Date;
}) {
  const { id, whatsappJid, attending, now, promptUpdatedAt } = params;
  const result = await prisma.$transaction(async (tx) => {
    const state = await bindAppointmentConversationState(tx, t.tenantId);
    const { scope, professional } = state;
    const { tenantId } = scope;
    const patient = await tx.patient.findUnique({
      where: { tenantId_whatsappJid: { tenantId, whatsappJid } },
      select: { id: true },
    });
    if (!patient) return null;

    const owned = {
      id, ...scope, patientId: patient.id,
      patient: { tenantId, whatsappJid }, service: { tenantId },
    };
    const where = {
      ...owned, status: "CONFIRMED" as const, startsAt: { gt: now },
      confirmationRequestedAt: { not: null }, confirmationRespondedAt: null,
    };
    const appt = await tx.appointment.findFirst({ where, include: { service: true, patient: true } });
    if (!appt) {
      const stale = await tx.appointment.findFirst({
        where: { ...owned, OR: [{ status: "CANCELLED" }, { startsAt: { lte: now } }] },
        select: { id: true, patient: { select: { whatsappJid: true } } },
      });
      if (stale) await state.deleteCancelledAppointmentState(stale.patient.whatsappJid, stale.id, promptUpdatedAt);
      return null;
    }
    if (!appt.confirmationRequestedAt) return null;
    if (attending !== null) {
      const { count } = await tx.appointment.updateMany({
        where: { ...where, serviceId: appt.serviceId, confirmationRequestedAt: appt.confirmationRequestedAt },
        data: {
          confirmationResponse: attending,
          confirmationRespondedAt: now,
          ...(attending ? {} : cancellationData("PATIENT", "Avisó que no puede asistir")),
        },
      });
      if (count !== 1) return null;
      if (!attending) await state.deleteCancelledAppointmentState(appt.patient.whatsappJid, appt.id);
    }
    return { appt, professional, tenantId };
  });
  if (!result) return null;
  const { appt, professional, tenantId } = result;
  if (attending === false) await notifyProfessionalOfCancellation(appt, professional, tenantId);
  return { serviceName: appt.service.name, startsAt: appt.startsAt, tz: professional.timezone };
}

export type SetAppointmentStatusResult = {
  appointment: Appointment;
  /** Solo si el estado nuevo es COMPLETED. */
  consultation: { id: string; created: boolean } | null;
  /** true si al salir de COMPLETED se borró la consulta vacía. */
  removedEmptyConsultation: boolean;
};

/**
 * Cambia el estado de un turno y mantiene su consulta (HU-003), en una transacción:
 * - a COMPLETED: crea la consulta del turno si no tiene (una por turno, `appointmentId` único).
 * - de COMPLETED a otro estado: borra la consulta solo si está vacía; si tiene contenido, la conserva (D3).
 * Cualquier camino (web, bot o cron) que complete o descomplete un turno tiene que pasar por acá.
 */
export async function setAppointmentStatus(t: TenantRef, params: {
  id: string;
  status: Extract<AppointmentStatus, "COMPLETED" | "NO_SHOW" | "CONFIRMED">;
}): Promise<SetAppointmentStatusResult> {
  const run = () =>
    prisma.$transaction(async (tx): Promise<SetAppointmentStatusResult> => {
      const { scope } = await resolveTenantSchedulingContext(tx, t.tenantId);
      const where = { id: params.id, ...scope };
      const prev = await tx.appointment.findUniqueOrThrow({
        where,
        include: {
          consultation: {
            include: {
              _count: { select: { evolutionEntries: true } },
              prescription: { select: { id: true } },
            },
          },
        },
      });
      const attached = prev.consultation;
      if (attached && (attached.patientId !== prev.patientId || attached.tenantId !== scope.tenantId)) {
        throw new Error("La consulta no pertenece a la paciente y al consultorio del turno.");
      }
      const appointment = await tx.appointment.update({
        where: { ...where, patientId: prev.patientId },
        data: { status: params.status },
      });
      // HU-019 (T5): volver un turno futuro a CONFIRMED mantiene el invariante "una archivada no
      // tiene turnos pendientes".
      if (params.status === "CONFIRMED" && prev.startsAt >= new Date()) {
        await unarchiveInTx(tx, scope.tenantId, prev.patientId);
      }

      let consultation: SetAppointmentStatusResult["consultation"] = null;
      let removedEmptyConsultation = false;

      if (params.status === "COMPLETED") {
        if (attached) {
          consultation = { id: attached.id, created: false };
        } else {
          const created = await tx.consultation.create({
            data: {
              tenantId: scope.tenantId,
              patientId: prev.patientId,
              appointmentId: prev.id,
              consultedAt: prev.startsAt,
            },
          });
          consultation = { id: created.id, created: true };
        }
      } else if (prev.status === "COMPLETED" && attached) {
        const c = attached;
        if (
          isConsultationEmpty({
            measurementCount: c._count.evolutionEntries,
            hasPrescription: c.prescription != null,
            hasPlan: c.planId != null,
            notes: c.notes,
          })
        ) {
          // El filtro repite la condición por si alguien cargó algo entre la lectura y el borrado.
          const { count } = await tx.consultation.deleteMany({
            where: {
              id: c.id,
              tenantId: scope.tenantId,
              patientId: prev.patientId,
              appointmentId: prev.id,
              notes: null,
              planId: null,
              evolutionEntries: { none: {} },
              prescription: { is: null },
            },
          });
          removedEmptyConsultation = count === 1;
        }
      }

      return { appointment, consultation, removedEmptyConsultation };
    });

  try {
    return await run();
  } catch (err) {
    // Carrera: otro request creó la consulta del turno entre la lectura y el create. La
    // transacción se revirtió entera; al reintentar, la consulta ya existe (created: false).
    if (
      params.status === "COMPLETED" &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return run();
    }
    throw err;
  }
}
