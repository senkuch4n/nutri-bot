import assert from "node:assert/strict";
import { prisma, PrismaClient } from "../index";
import { bindAppointmentConversationState, findConversationState, saveConversationState } from "../domain/conversationState";
import { enqueueMessage, outboxOwnershipWhere } from "../domain/outbox";
import { prepareQueuedReminder } from "../domain/reminders";
import { getTenantAccess } from "../domain/subscriptions";

// Called only after the parent probe validates the disposable database and restores access.
export async function checkReminderRetirement(tenantId: string, otherTenantId: string, now: Date) {
  const tenant = { tenantId };
  const other = { tenantId: otherTenantId };
  assert.equal((await getTenantAccess(tenantId, now)).mode, "full");
  const jid = "15550100300@s.whatsapp.net";
  const professional = await prisma.professional.create({
    data: { id: 30_030, tenantId, name: "Reminder probe", email: "reminders@example.test" },
  });
  const agenda = await prisma.agenda.create({ data: { tenantId, professionalId: professional.id, isPrimary: true } });
  const patient = await prisma.patient.create({ data: { tenantId, whatsappJid: jid, phone: "15550100300" } });
  const service = await prisma.service.create({ data: { tenantId, name: "Reminder probe", price: 0, durationMin: 30 } });
  const requestedAt = new Date(+now - 3_600_000);
  const startsAt = new Date(+now - 1_800_000);
  const endsAt = now;
  const kind = "CONFIRMATION_REQUEST" as const;
  const lastError = "Recordatorio ya no vigente";
  const competing = new PrismaClient();
  try {
    for (const scenario of ["lost outbox update", "exact prompt", "replaced prompt"] as const) {
      const appt = await prisma.appointment.create({ data: {
        tenantId, agendaId: agenda.id, patientId: patient.id, serviceId: service.id,
        startsAt, endsAt, createdBy: "PROFESSIONAL", priceSnapshot: 0,
        bookedAt: new Date(+requestedAt - 1), confirmationRequestedAt: requestedAt,
      } });
      const context = { apptId: appt.id };
      const lookup = { appointmentId_kind_dedupeKey: { appointmentId: appt.id, kind, dedupeKey: "" } };
      assert.equal(await enqueueMessage(tenant, { ...lookup.appointmentId_kind_dedupeKey, toJid: jid, body: "Undelivered fixture" }), true);
      // The outbox writer uses the wall clock; backdate the synthetic row to the time it was queued.
      const queued = await prisma.outboundMessage.update({ where: lookup, data: { createdAt: requestedAt } });
      await saveConversationState(tenant, jid, "CONFIRM_ATTENDANCE", context);
      // Pin the old version independently of the simulated license clock.
      const oldVersion = new Date("2000-01-01T00:00:00Z");
      const oldPrompt = await prisma.conversationState.update({
        where: { tenantId_patientJid: { tenantId, patientJid: jid } }, data: { updatedAt: oldVersion },
      });
      // Deliberately match the JID, step, appointment key and version to test tenant scoping itself.
      await saveConversationState(other, jid, "CONFIRM_ATTENDANCE", context);
      const otherPrompt = await prisma.conversationState.update({
        where: { tenantId_patientJid: { tenantId: otherTenantId, patientJid: jid } }, data: { updatedAt: oldVersion },
      });

      // Mirror the relevant worker protocol without starting its periodic consumer:
      // prepare, conditionally fail the outbox row, then retire in the same transaction.
      const { changed, replacement } = await prisma.$transaction(async (tx) => {
        let replacement: typeof oldPrompt | undefined;
        const where = { ...outboxOwnershipWhere(tenantId), id: queued.id, status: "PENDING" as const };
        const msg = await tx.outboundMessage.findFirstOrThrow({ where });
        const decision = await prepareQueuedReminder(tx, tenant, msg, now);
        assert.ok(decision && "retire" in decision, `${scenario}: stale undelivered request should be retireable`);
        if (scenario === "lost outbox update") {
          await competing.outboundMessage.update({ where: { id: msg.id }, data: { attempts: { increment: 1 } } });
        } else if (scenario === "replaced prompt") {
          // Commit on a separate connection after prepare read the old version. Keep
          // step and appointment identical so only the version fence protects the replacement.
          replacement = await competing.$transaction(async (writer) => {
            const state = await bindAppointmentConversationState(writer, tenantId);
            await state.upsertAttendancePrompt(jid, appt.id);
            return writer.conversationState.findUniqueOrThrow({ where: { tenantId_patientJid: { tenantId, patientJid: jid } } });
          });
          assert.ok(+replacement.updatedAt > +oldPrompt.updatedAt);
        }
        const { count } = await tx.outboundMessage.updateMany({
          where: { ...where, attempts: msg.attempts, dedupeKey: msg.dedupeKey },
          data: { status: "FAILED", lastError },
        });
        if (count === 1) await decision.retire();
        return { changed: count, replacement };
      }, { isolationLevel: "ReadCommitted" });

      const lost = scenario === "lost outbox update";
      assert.equal(changed, lost ? 0 : 1, scenario);
      assert.deepEqual(await prisma.outboundMessage.findUniqueOrThrow({ where: lookup }), lost
        ? { ...queued, attempts: queued.attempts + 1 }
        : { ...queued, status: "FAILED", lastError });
      const { confirmationRequestedAt, confirmationRespondedAt } = await prisma.appointment.findUniqueOrThrow({ where: { id: appt.id } });
      assert.deepEqual(confirmationRequestedAt, lost ? requestedAt : null, scenario);
      assert.equal(confirmationRespondedAt, null, scenario);
      const prompt = await findConversationState(tenant, jid);
      if (lost) {
        assert.deepEqual(prompt, oldPrompt);
      } else if (scenario === "replaced prompt") {
        assert.ok(replacement);
        assert.deepEqual(prompt, replacement);
      } else {
        assert.ok(prompt);
        assert.ok(+prompt.updatedAt > +oldPrompt.updatedAt);
        assert.deepEqual(prompt, { ...oldPrompt, updatedAt: prompt.updatedAt, step: "DORMANT", context: {} });
      }
      assert.deepEqual(await findConversationState(other, jid), otherPrompt);
    }
  } finally {
    await competing.$disconnect();
  }
  console.log("S2/S4: stale outbox retirement respected the conditional update, prompt version fence, and tenant scope");
}
