// Run only after applying migrations externally to a fresh, unseeded, disposable PostgreSQL DB.
// Use database hu034_<nonce>, where nonce is 32 lowercase hex digits; the launcher drops the DB.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

const nonce = process.env.HU034_DISPOSABLE_NONCE ?? "";
const database = `hu034_${nonce}`;
const url = process.env.DATABASE_URL ?? "";
if (!/^[a-f0-9]{32}$/.test(nonce) ||
    !new RegExp(`^postgresql://postgres:[a-f0-9]{36}@127\\.0\\.0\\.1:[1-9][0-9]{0,4}/${database}$`).test(url)) {
  throw new Error("Use a fresh disposable localhost PostgreSQL database and set HU034_DISPOSABLE_NONCE.");
}
// Fail before importing Prisma or loading any domain modules if the URL does not match.
const { prisma, Prisma } = await import("../index");
const { createAppointment, SlotUnavailableError } = await import("../domain/appointments");
const { previewAgendaAbsence, saveAgendaAbsence } = await import("../domain/absences");
const { getAvailableSlotsForService } = await import("../domain/availability");
const { enqueueAfterHoursDigest, listInquiries, recordInquiryMessage } = await import("../domain/inquiries");

const year = new Date().getUTCFullYear() + 1;
const range = { startsOn: `${year}-01-01`, endsOn: `${year}-01-20` };
const localSlot = (date: string) => new Date(`${date}T23:00:00-03:00`);
const firstDay = localSlot(range.startsOn);
const lastDay = localSlot(range.endsOn);
const nextDay = localSlot(`${year}-01-21`);
const gateKey = 34034;

async function assertFreshDatabase() {
  const [server] = await prisma.$queryRaw<{ db: string; schema: string }[]>`
    SELECT current_database()::text AS db, current_schema()::text AS schema`;
  assert.deepEqual(server, { db: database, schema: "public" });
  assert.equal(await prisma.tenant.count({ where: { id: { not: "legacy-tenant" } } }), 0);
  for (const count of await Promise.all([
    prisma.professional.count(), prisma.agenda.count(), prisma.patient.count(), prisma.service.count(),
    prisma.agendaAbsence.count(), prisma.appointment.count(), prisma.outboundMessage.count(),
  ])) assert.equal(count, 0, "Use a freshly migrated, unseeded database");
}

async function fixture(label: string, professionalId: number) {
  const { id: tenantId } = await prisma.tenant.create({ data: { name: `HU-034 synthetic ${label}` } });
  await prisma.professional.create({ data: {
    tenantId, id: professionalId, name: `Synthetic ${label}`, email: `${label}@example.test`,
    timezone: "America/Argentina/Buenos_Aires",
  } });
  const agenda = await prisma.agenda.create({ data: { tenantId, professionalId, isPrimary: true } });
  const patient = await prisma.patient.create({ data: {
    tenantId, whatsappJid: "12025550100@s.whatsapp.net", phone: "12025550100", archivedAt: new Date(0),
  } });
  const service = await prisma.service.create({ data: { tenantId, name: "Synthetic service", price: 100, durationMin: 30 } });
  await prisma.availabilityRule.createMany({ data: Array.from({ length: 7 }, (_, weekday) => ({
    agendaId: agenda.id, weekday, startTime: "23:00", endTime: "23:30",
  })) });
  const tenant = { tenantId };
  return {
    tenant, agendaId: agenda.id, patientId: patient.id,
    slots: (from: Date, to = from) => getAvailableSlotsForService(tenant, { serviceId: service.id, from, to }),
    book: (startsAt: Date) => createAppointment(tenant, {
      patientId: patient.id, serviceId: service.id, startsAt, createdBy: "PATIENT",
      notifyPatient: false, professionalAlertJid: null,
    }),
  };
}

async function assertConstraint(
  id: string, tenantId: string, agendaId: string, startsOn: string, endsOn: string,
  sqlstate: string, constraint: string,
) {
  // Raw SQL bypasses validation in the domain; verify the exact error from the migration.
  await assert.rejects(prisma.$executeRaw`
    INSERT INTO "AgendaAbsence" ("id", "tenantId", "agendaId", "startsOn", "endsOn")
    VALUES (${id}, ${tenantId}, ${agendaId}, ${startsOn}::date, ${endsOn}::date)`, (error) => {
    assert.ok(error instanceof Prisma.PrismaClientKnownRequestError);
    assert.equal(error.code, "P2010");
    assert.equal(error.meta?.code, sqlstate);
    assert.ok(String(error.meta?.message).includes(constraint), `Expected violation of ${constraint}`);
    return true;
  });
}

async function installInsertGates() {
  // Both contenders are real domain transactions. The first is paused in its INSERT,
  // after acquiring the production scheduling row lock; the gate itself never takes that row lock.
  await prisma.$executeRaw`CREATE FUNCTION hu034_insert_gate() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM pg_advisory_xact_lock(34034);
      RETURN NEW;
    END;
  $$`;
  await prisma.$executeRaw`CREATE TRIGGER hu034_appointment_gate BEFORE INSERT ON "Appointment"
    FOR EACH ROW EXECUTE FUNCTION hu034_insert_gate()`;
  await prisma.$executeRaw`CREATE TRIGGER hu034_absence_gate BEFORE INSERT ON "AgendaAbsence"
    FOR EACH ROW EXECUTE FUNCTION hu034_insert_gate()`;
}

async function race<First, Second>(firstCall: () => Promise<First>, secondCall: () => Promise<Second>) {
  const jobs: Promise<unknown>[] = [];
  const observe = <T>(run: () => Promise<T>) => {
    const result = run().then(
      (value) => ({ status: "fulfilled" as const, value }),
      (reason: unknown) => ({ status: "rejected" as const, reason }),
    );
    jobs.push(result);
    return result;
  };
  try {
    const contenders = await prisma.$transaction(async (control) => {
      const [gate] = await control.$queryRaw<{ pid: number }[]>`
        SELECT pg_backend_pid() AS pid FROM pg_advisory_xact_lock(${gateKey}::bigint)`;
      assert.ok(gate, "Advisory gate did not return its PostgreSQL backend PID");
      const deadline = performance.now() + 3500; // Below the default domain transaction timeout.
      const first = observe(firstCall);
      let firstPid: number | undefined;
      while (firstPid === undefined && performance.now() < deadline) {
        // pg_stat_activity otherwise reuses its first snapshot inside this transaction.
        await control.$queryRaw`SELECT 1 FROM pg_stat_clear_snapshot()`;
        const [waiting] = await control.$queryRaw<{ pid: number }[]>`
          SELECT activity.pid FROM pg_stat_activity AS activity
          WHERE activity.datname = current_database() AND activity.wait_event = 'advisory'
            AND ${gate.pid}::int = ANY(pg_blocking_pids(activity.pid))`;
        firstPid = waiting?.pid;
      }
      assert.ok(firstPid, "First transaction never reached its gated INSERT");
      const second = observe(secondCall);
      while (performance.now() < deadline) {
        await control.$queryRaw`SELECT 1 FROM pg_stat_clear_snapshot()`;
        const [waiting] = await control.$queryRaw<{ blocked: boolean }[]>`
          SELECT EXISTS (
            SELECT FROM pg_stat_activity AS activity
            WHERE activity.datname = current_database()
              AND activity.query LIKE '%FOR UPDATE OF p%'
              AND ${firstPid}::int = ANY(pg_blocking_pids(activity.pid))
          ) AS blocked`;
        if (waiting?.blocked) return { first, second };
      }
      assert.fail("Second transaction never waited on the first transaction's scheduling lock");
    }); // Commit releases the INSERT gate only after PostgreSQL has observed both waits.
    return await Promise.all([contenders.first, contenders.second] as const);
  } finally {
    await Promise.all(jobs);
  }
}

function fulfilled<T>(result: PromiseSettledResult<T>): T {
  if (result.status === "rejected") throw result.reason;
  return result.value;
}

async function assertDeferredInquiries(absent: Awaited<ReturnType<typeof fixture>>) {
  // Both scheduling fixtures are absent. Give the isolation check a third tenant with no absence.
  const present = await fixture("inquiries-present", 34003);
  const previousAt = new Date(firstDay.getTime() - 86_400_000); // Dec 31, 23:00 local.
  const during = (time: string) => new Date(`${range.endsOn}T${time}:00-03:00`);
  const checkAt = during("09:00");
  const returnsAt = new Date(`${year}-01-21T09:00:00-03:00`);
  const config = { enabled: true, start: "22:00", end: "09:00" };
  const alertJid = "12025550101@s.whatsapp.net"; // Synthetic; no transport is used.
  const emptyDigest = { digested: 0, outboundId: null };
  const digest = (tenant: typeof absent.tenant, now: Date) => enqueueAfterHoursDigest(tenant, { now, config, alertJid });
  const inquiryById = (id: string) => prisma.patientInquiry.findUniqueOrThrow({ where: { id } });
  const outbox = (tenant: typeof absent.tenant) => prisma.outboundMessage.findMany({ where: tenant });

  const previous = await recordInquiryMessage(absent.tenant, {
    patientId: absent.patientId, text: "Previous eligible inquiry", at: previousAt, afterHours: true,
  });
  assert.equal(previous.created, true);
  assert.equal(previous.inquiry.status, "PENDING");
  assert.equal(previous.inquiry.receivedAfterHours, true);
  assert.equal(previous.inquiry.digestedAt, null);
  const unrelated = await recordInquiryMessage(present.tenant, {
    patientId: present.patientId, text: "Other tenant inquiry", at: during("00:05"), afterHours: true,
  });

  const deferred = await recordInquiryMessage(absent.tenant, {
    patientId: absent.patientId, text: "Deferred inquiry", at: during("00:10"), afterHours: true,
    deferred: true, inquiryId: previous.inquiry.id,
  });
  assert.equal(deferred.created, true, "Do not merge into the digest-eligible row");
  assert.notEqual(deferred.inquiry.id, previous.inquiry.id);
  const followUpAt = during("00:11");
  // Pin how the actual Prisma PostgreSQL connection binds a Date in a raw query.
  const [cast] = await prisma.$queryRaw<{ parameterType: string; utcClock: Date }[]>`
    SELECT pg_typeof(${followUpAt})::text AS "parameterType",
           (${followUpAt}::timestamptz AT TIME ZONE 'UTC') AS "utcClock"`;
  assert.deepEqual(cast, { parameterType: "timestamp with time zone", utcClock: followUpAt });
  const beforeAppend = Date.now();
  const followUp = await recordInquiryMessage(absent.tenant, {
    patientId: absent.patientId, text: "Follow-up", at: followUpAt, afterHours: true,
    deferred: true, inquiryId: deferred.inquiry.id,
  });
  assert.equal(followUp.created, false);
  assert.equal(followUp.inquiry.id, deferred.inquiry.id);
  assert.equal(followUp.inquiry.body, "Deferred inquiry\nFollow-up");
  assert.deepEqual(followUp.inquiry.lastMessageAt, followUpAt);
  const appendUpdatedAt = followUp.inquiry.updatedAt.getTime();
  assert.ok(appendUpdatedAt >= beforeAppend && appendUpdatedAt <= Date.now(), "Append updatedAt must be a UTC instant");
  assert.equal(followUp.inquiry.status, "PENDING");
  assert.equal(followUp.inquiry.receivedAfterHours, false);
  assert.equal(followUp.inquiry.digestedAt, null);
  assert.deepEqual(await inquiryById(previous.inquiry.id), previous.inquiry);
  assert.deepEqual(await outbox(absent.tenant), [], "No immediate alert enqueued");

  assert.deepEqual(await digest(absent.tenant, checkAt), emptyDigest);
  assert.deepEqual(await inquiryById(previous.inquiry.id), previous.inquiry);
  assert.deepEqual(await inquiryById(deferred.inquiry.id), followUp.inquiry);
  assert.deepEqual(await inquiryById(unrelated.inquiry.id), unrelated.inquiry);
  assert.deepEqual(await outbox(absent.tenant), []);
  const otherDigest = await digest(present.tenant, checkAt);
  assert.equal(otherDigest.digested, 1);
  assert.ok(otherDigest.outboundId);
  assert.deepEqual((await inquiryById(unrelated.inquiry.id)).digestedAt, checkAt);
  assert.deepEqual((await outbox(present.tenant)).map(({ id, kind }) => ({ id, kind })), [
    { id: otherDigest.outboundId, kind: "PROFESSIONAL_ALERT" },
  ]);

  const resumed = await digest(absent.tenant, returnsAt);
  assert.equal(resumed.digested, 1);
  assert.ok(resumed.outboundId);
  assert.deepEqual(await digest(absent.tenant, returnsAt), emptyDigest);
  const digestedPrevious = await inquiryById(previous.inquiry.id);
  assert.deepEqual(digestedPrevious, { ...previous.inquiry, digestedAt: returnsAt, updatedAt: digestedPrevious.updatedAt });
  assert.deepEqual(await inquiryById(deferred.inquiry.id), followUp.inquiry);
  const pending = (await listInquiries(absent.tenant)).filter(({ status }) => status === "PENDING");
  assert.deepEqual(pending.map(({ id, body }) => ({ id, body })), [previous.inquiry, followUp.inquiry]
    .map(({ id, body }) => ({ id, body })));
  assert.deepEqual((await outbox(absent.tenant)).map(({ id, kind, toJid }) => ({ id, kind, toJid })), [
    { id: resumed.outboundId, kind: "PROFESSIONAL_ALERT", toJid: alertJid },
  ]);
  console.log("PASS S5: deferred inquiry stays pending and never digests; previous and other-tenant inquiries retain normal digest delivery");
}

try {
  await assertFreshDatabase();
  const a = await fixture("booking-first", 34001);
  const b = await fixture("absence-first", 34002);
  await assertConstraint("bad-range", a.tenant.tenantId, a.agendaId, range.endsOn, range.startsOn,
    "23514", "AgendaAbsence_valid_range_check");
  await assertConstraint("bad-tenant", a.tenant.tenantId, b.agendaId, range.startsOn, range.endsOn,
    "23503", "AgendaAbsence_agendaId_tenantId_fkey");
  assert.equal(await prisma.agendaAbsence.count(), 0);
  console.log("PASS S1: reversed range and cross-tenant agenda rejected by PostgreSQL");

  await installInsertGates();
  const preview = await previewAgendaAbsence(a.tenant, range);
  assert.deepEqual(preview.appointments, []);
  const [booking, earlySave] = await race(
    () => a.book(firstDay),
    () => saveAgendaAbsence(a.tenant, { ...range, acknowledged: preview.acknowledgement }),
  );
  const appointment = fulfilled(booking);
  assert.equal(appointment.status, "CONFIRMED");
  assert.deepEqual(appointment.startsAt, firstDay);
  const reconfirm = fulfilled(earlySave);
  assert.equal(reconfirm.kind, "confirmation_required");
  assert.deepEqual(reconfirm.appointments.map(({ id }) => id), [appointment.id]);
  assert.equal(await prisma.agendaAbsence.count({ where: a.tenant }), 0);
  const storedBefore = await prisma.appointment.findUniqueOrThrow({ where: { id: appointment.id } });
  assert.deepEqual(storedBefore, appointment);
  assert.equal((await saveAgendaAbsence(a.tenant, { ...range, acknowledged: reconfirm.acknowledgement })).kind, "saved");
  assert.deepEqual(await prisma.appointment.findMany({ where: a.tenant }), [storedBefore]);
  assert.equal(await prisma.outboundMessage.count(), 0);
  console.log("PASS S3: booking wins; save requires reconfirmation and preserves the full appointment without outbox writes");

  assert.deepEqual(await b.slots(lastDay), [lastDay], "The other tenant's absence must not hide this offered slot");
  const patientBefore = await prisma.patient.findUniqueOrThrow({ where: { id: b.patientId } });
  const [save, staleBooking] = await race(() => saveAgendaAbsence(b.tenant, range), () => b.book(lastDay));
  assert.equal(fulfilled(save).kind, "saved");
  assert.equal(staleBooking.status, "rejected");
  assert.ok(staleBooking.reason instanceof SlotUnavailableError, "The stale slot must fail final availability validation");
  assert.equal(await prisma.appointment.count({ where: b.tenant }), 0);
  assert.deepEqual(await prisma.patient.findUniqueOrThrow({ where: { id: b.patientId } }), patientBefore);
  assert.equal(await prisma.outboundMessage.count(), 0);
  console.log("PASS S2: absence wins; stale booking is rejected without appointment, patient or outbox writes");

  assert.deepEqual(await b.slots(firstDay, nextDay), [nextDay]);
  console.log("PASS S1/S4: inclusive local range, and regular availability resumes on the next civil day");

  await assertDeferredInquiries(b);
} finally {
  await prisma.$disconnect();
}
