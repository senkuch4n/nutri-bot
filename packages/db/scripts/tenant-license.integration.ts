// Run only via test-tenant-license-integration.sh (disposable PostgreSQL).
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { addBillingPeriod } from "@nutri-bot/core";

const db = process.env.LICENSE_PROBE_DB ?? "";
const phase = process.argv[2];
assert.match(db, /^hu030_[a-f0-9]{24}$/);
assert.match(process.env.DATABASE_URL ?? "", new RegExp(`^postgresql://postgres:[a-f0-9]{36}@127\\.0\\.0\\.1:[0-9]+/${db}$`));
assert.equal(process.env.NODE_ENV, "test");
assert.ok(phase === "write" || phase === "restart");
globalThis.fetch = async () => { throw new Error("Network fetch disabled in license probe"); };

const { prisma } = await import("../index");
const {
  cancelTenantSubscription, getTenantAccess, startTenantSubscription, syncAuthorizedPayment, syncSubscriptionBillingSwitch,
  syncSubscriptionByPreapprovalId, syncSubscriptionPayment,
} = await import("../domain/subscriptions");
const { listCurrentOwnerLicenseNotices, runTenantLicenseNoticeEmails } = await import("../domain/tenant-license-notices");
const { checkReminderRetirement } = await import("./tenant-license-reminders.integration");
type Gateway = import("../domain/subscriptionsGateway").ArziumMercadoPagoGateway;
type Notice = Awaited<ReturnType<typeof listCurrentOwnerLicenseNotices>>[number];
type Email = import("../domain/tenant-license-notices").TenantLicenseNoticeEmail;
type EmailResult = import("../domain/tenant-license-notices").TenantLicenseNoticeEmailResult;
const env = {
  ARZIUM_SUBSCRIPTIONS_ENABLED: "true",
  ARZIUM_MERCADOPAGO_MODE: "sandbox",
  ARZIUM_MERCADOPAGO_ACCESS_TOKEN: "TEST-license-probe",
  ARZIUM_MERCADOPAGO_USER_ID: "424242",
  ARZIUM_MERCADOPAGO_WEBHOOK_SECRET: "probe-secret",
  AUTH_URL: "https://probe.example.test",
  NODE_ENV: "test",
};
const tenant = "license-probe-a";
const other = "license-probe-b";
const sub = "license-probe-sub";
const paidFrom = new Date("2026-10-01T05:00:00Z");
const renewal = new Date("2026-11-01T05:00:00Z");
const first = new Date("2026-11-01T01:30:00-04:00");
// New York changes offset during grace: 48 elapsed hours, not two local calendar days.
const deadline = new Date("2026-11-03T00:30:00-05:00");
const confirming = { mode: "full", reason: "confirming", endsAt: new Date(+renewal + 24 * 3_600_000) };
const suspended = { mode: "read_only", reason: "suspended" };
const unrelated = { mode: "full", reason: "not_enrolled" };
const unexpected = async (): Promise<never> => { throw new Error("Unexpected gateway call"); };

function sync(id: "1001" | "1002", status: "approved" | "rejected", at: Date, retry = 0, source: "WEBHOOK" | "RECONCILIATION" = "WEBHOOK") {
  const gateway: Gateway = {
    createPreapproval: unexpected, getPreapproval: unexpected, cancelPreapproval: unexpected,
    searchPreapprovalsByReference: unexpected, searchAuthorizedPayments: unexpected, getPayment: unexpected,
    async getAuthorizedPayment(requested) {
      assert.equal(requested, id);
      const debit = id === "1001" ? paidFrom : renewal;
      return {
        id: Number(id), preapproval_id: sub, status: "processed", transaction_amount: 60000,
        currency_id: "ARS", retry_attempt: retry, debit_date: debit.toISOString(),
        last_modified: at.toISOString(), payment: { id: Number(`9${id}`), status },
      };
    },
  };
  return syncAuthorizedPayment(id, source, {}, { env, gateway, now: () => at });
}

async function checkDeadline() {
  // Before the rejection the renewal is only waiting to be confirmed.
  assert.deepEqual(await getTenantAccess(tenant, new Date(first.getTime() - 1)), confirming);
  const grace = { mode: "full", reason: "grace", endsAt: deadline };
  assert.deepEqual(await getTenantAccess(tenant, first), grace);
  assert.deepEqual(await getTenantAccess(tenant, new Date(deadline.getTime() - 1)), grace);
  assert.deepEqual(await getTenantAccess(tenant, deadline), suspended);
  assert.deepEqual(await getTenantAccess(other, deadline), unrelated);
}

async function concurrentRetry() {
  const at = new Date(first.getTime() + 60 * 60 * 1000);
  let retries: Promise<PromiseSettledResult<unknown>[]> | undefined;
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TenantSubscription" WHERE id = ${sub} FOR UPDATE`;
      retries = Promise.allSettled([
        sync("1002", "rejected", at, 1),
        sync("1002", "rejected", at, 1, "RECONCILIATION"),
      ]);
      for (let i = 0; i < 60; i++) {
        await tx.$queryRaw`SELECT pg_stat_clear_snapshot()::text`;
        const [{ waiting }] = await tx.$queryRaw<[{ waiting: number }]>`
          SELECT count(*)::int AS waiting FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'
            AND query LIKE '%"TenantSubscription"%FOR UPDATE%'
        `;
        if (waiting === 2) return; // Commit the holder only after observing both real waiters.
        await delay(25);
      }
      assert.fail("Did not observe both public sync calls waiting on the row lock");
    });
  } finally {
    await retries;
  }
  assert.ok(retries);
  const results = (await retries).map((r) => {
    if (r.status === "rejected") throw r.reason;
    return r.value;
  });
  assert.deepEqual(results.sort(), ["applied", "unchanged"]);
}

const staff = "license-probe-staff";
const outsideOwner = "license-probe-other-owner";
const ownerAddress = "owner@example.test";
// The paid period ends during New York's fall-back day. These are elapsed UTC hours.
const warnings = [
  { kind: "EXPIRES_72H", effectiveAt: new Date("2026-10-29T05:00:00Z") },
  { kind: "EXPIRES_48H", effectiveAt: new Date("2026-10-30T05:00:00Z") },
  { kind: "EXPIRES_24H", effectiveAt: new Date("2026-10-31T05:00:00Z") },
] as const satisfies readonly Notice[];
const rejected: Notice = { kind: "RENEWAL_REJECTED", effectiveAt: first };
const expired: Notice = { kind: "SUSPENDED", effectiveAt: deadline };
const before = (at: Date) => new Date(+at - 1);

async function checkPanel(at: Date, expected: readonly Notice[]) {
  assert.deepEqual(await listCurrentOwnerLicenseNotices(tenant, tenant, at), expected);
  assert.deepEqual(await listCurrentOwnerLicenseNotices(tenant, staff, at), []);
  assert.deepEqual(await listCurrentOwnerLicenseNotices(tenant, outsideOwner, at), []);
  assert.deepEqual(await listCurrentOwnerLicenseNotices(other, outsideOwner, at), []);
}

/** Expiry warnings are only for a trial or a canceled subscription; an active one renews by itself. */
async function whileCanceled(run: () => Promise<void>) {
  await prisma.tenantSubscription.update({ where: { id: sub }, data: { status: "CANCELED", canceledAt: paidFrom } });
  try {
    await run();
  } finally {
    await prisma.tenantSubscription.update({ where: { id: sub }, data: { status: "ACTIVE", canceledAt: null } });
  }
}

const counts = (accepted = 0, retryable = 0) => ({ scanned: 1, accepted, retryable, stopped: 0, nextCursor: null });
function captureEmails(status: EmailResult["status"] = "accepted") {
  const messages: Email[] = [];
  const send = async (email: Email): Promise<EmailResult> => {
    messages.push(email);
    return { status };
  };
  return { messages, send };
}

// HU-036 (D3). Without this row billing counts as off and nobody is ever suspended.
const billingSince = new Date("2026-01-01T00:00:00Z");
const switchBilling = (at: Date, enabled = "true") =>
  syncSubscriptionBillingSwitch({ env: { ...env, ARZIUM_SUBSCRIPTIONS_ENABLED: enabled }, now: () => at });

/** Two runs at once, as when the bot starts next to its own cron: one of them stores the instant. */
async function switchOnTwice(at: Date) {
  assert.deepEqual((await Promise.all([switchBilling(at), switchBilling(at)])).sort(), ["enabled", "unchanged"]);
  assert.deepEqual(await prisma.subscriptionBillingSwitch.findMany(), [{ mode: "SANDBOX", enabledAt: at }]);
}

/** HU-036: a third clinic lives its trial of Numa, the billing switch and its first subscription. */
async function checkTrial() {
  const clinic = { tenantId: "license-probe-trial" };
  const owner = { userId: "license-probe-trial" };
  const later = (from: Date, hours: number, ms = 0) => new Date(+from + hours * 3_600_000 + ms);
  const access = (at: Date) => getTenantAccess(clinic.tenantId, at);
  const trialEnd = new Date("2027-02-01T15:40:00-03:00");
  const trialEnded = { mode: "read_only", reason: "trial_ended" };
  await prisma.subscriptionPlan.create({ data: {
    id: "license-probe-plan", code: "license-probe", mode: "SANDBOX", name: "Without free days", amount: 60000, frequency: 1, frequencyUnit: "MONTHS",
  } });
  await prisma.user.create({ data: { id: owner.userId, email: "trial@example.test" } });
  await prisma.tenant.create({ data: {
    id: clinic.tenantId, trial: { create: { usedByUserId: owner.userId, startedAt: later(trialEnd, -30 * 24), endsAt: trialEnd } },
  } });

  let at = later(trialEnd, -24);
  const preapprovals = new Map<string, Record<string, unknown>>();
  const gateway: Gateway = {
    async createPreapproval(body) {
      const id = `trial-pre-${preapprovals.size}`;
      preapprovals.set(id, { ...body, id, collector_id: 424242, init_point: `https://mp.example.test/${id}`, next_payment_date: at.toISOString() });
      return preapprovals.get(id);
    },
    async getPreapproval(id) { return preapprovals.get(id); },
    async cancelPreapproval(id) { preapprovals.get(id)!.status = "cancelled"; },
    async searchPreapprovalsByReference() { return []; },
    async getAuthorizedPayment(id) {
      return {
        id: Number(id), preapproval_id: `trial-pre-${preapprovals.size - 1}`, status: "processed", transaction_amount: 60000, currency_id: "ARS",
        retry_attempt: 0, debit_date: at.toISOString(), payment: { id: Number(`9${id}`), status: "approved" },
      };
    },
    searchAuthorizedPayments: unexpected, getPayment: unexpected,
  };
  const deps = { env, gateway, now: () => at };
  const checkout = async () => {
    const started = await startTenantSubscription(clinic, owner, { planId: "license-probe-plan", payerEmail: "payer@example.test" }, deps);
    assert.equal(started.ok, true);
    return `trial-pre-${preapprovals.size - 1}`;
  };
  const report = async (id: string, status: "authorized" | "cancelled") => {
    preapprovals.get(id)!.status = status;
    assert.equal(await syncSubscriptionByPreapprovalId(id, "WEBHOOK", {}, deps), "applied");
  };

  // It works without a card until the exact limit; opening and abandoning a checkout does not move it.
  const running = { mode: "full", reason: "numa_trial", endsAt: trialEnd };
  assert.deepEqual(await access(at), running);
  const abandoned = await checkout();
  assert.deepEqual(await access(at), running);
  await report(abandoned, "cancelled");
  assert.deepEqual(await access(before(trialEnd)), running);
  assert.deepEqual(await access(trialEnd), trialEnded);
  assert.deepEqual(await getTenantAccess(other, trialEnd), unrelated);
  assert.deepEqual(await getTenantAccess(tenant, trialEnd), suspended);

  // Billing off: nobody is cut. On again: 72 hours for everybody, from the instant it was switched on.
  assert.equal(await switchBilling(trialEnd, "false"), "disabled");
  for (const id of [clinic.tenantId, tenant, other]) {
    assert.deepEqual(await getTenantAccess(id, later(trialEnd, 24 * 20)), { mode: "full", reason: "billing_off" });
  }
  await switchOnTwice(new Date("2027-03-01T10:00:00-03:00"));
  const limit = new Date("2027-03-04T10:00:00-03:00");
  assert.equal(await switchBilling(later(limit, -24)), "unchanged");
  for (const id of [clinic.tenantId, tenant, other]) {
    assert.deepEqual(await getTenantAccess(id, before(limit)), { mode: "full", reason: "billing_deadline", endsAt: limit });
  }
  assert.deepEqual(await access(limit), trialEnded);
  assert.deepEqual(await getTenantAccess(tenant, limit), suspended);
  assert.deepEqual(await getTenantAccess(other, limit), unrelated);

  // Subscribing now gives access back with the verified charge, not before, and a whole month from it.
  at = later(limit, 24);
  await report(await checkout(), "authorized");
  assert.deepEqual(await access(at), suspended);
  at = later(at, 1);
  assert.equal(await syncAuthorizedPayment("3001", "WEBHOOK", {}, deps), "applied");
  const paidUntil = addBillingPeriod(at, 1, "MONTHS");
  assert.deepEqual(await access(at), { mode: "full", reason: "paid", endsAt: paidUntil });

  // She cancels and the month ends with billing off: she works until 72 hours after it is switched on.
  assert.deepEqual(await cancelTenantSubscription(clinic, owner, deps), { ok: true });
  assert.equal(await switchBilling(at, "false"), "disabled");
  assert.deepEqual(await access(later(paidUntil, 24)), { mode: "full", reason: "billing_off" });
  await switchOnTwice(later(paidUntil, 48));
  assert.deepEqual(await access(later(paidUntil, 120, -1)), { mode: "full", reason: "billing_deadline", endsAt: later(paidUntil, 120) });
  assert.deepEqual(await access(later(paidUntil, 120)), suspended);

  assert.equal(await prisma.tenantTrial.count(), 1);
  assert.equal(await prisma.tenantSubscription.count({ where: clinic }), 2);
  await prisma.subscriptionBillingSwitch.update({ where: { mode: "SANDBOX" }, data: { enabledAt: billingSince } });
  console.log("HU-036: trial, billing switch and 72 hours at their exact limits; the other two clinics unaffected");
}

function checkEmail(messages: Email[], subject: string) {
  assert.equal(messages.length, 1);
  const [email] = messages;
  assert.equal(email.to, ownerAddress);
  assert.equal(email.subject, subject);
  assert.match(email.idempotencyKey, /^tenant-license-.+$/);
  return email;
}

async function writeWarningNotices() {
  await prisma.user.createMany({ data: [
    { id: staff, email: "staff@example.test" },
    { id: outsideOwner, email: "other-owner@example.test" },
  ] });
  await prisma.tenantMembership.createMany({ data: [
    { tenantId: tenant, userId: tenant, role: "OWNER" },
    { tenantId: tenant, userId: staff, role: "STAFF" },
    { tenantId: other, userId: outsideOwner, role: "OWNER" },
  ] });
  const keys = new Set<string>();
  for (const [index, warning] of warnings.entries()) {
    const { effectiveAt } = warning;
    const subject = `Tu licencia vence en las próximas ${[72, 48, 24][index]} horas`;
    await checkPanel(before(effectiveAt), warnings.slice(Math.max(0, index - 1), index));
    await checkPanel(effectiveAt, [warning]);

    const accepted = captureEmails();
    let sendAt = effectiveAt;
    if (index === 0) {
      const retry = captureEmails("retryable");
      // Keep the first fake send in flight until a sweep returns. Only the losing
      // sweep should be able to finish before release; duplicate callbacks are captured too.
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      const send = async (email: Email) => {
        const result = await retry.send(email);
        if (retry.messages.length === 1) await held;
        return result;
      };
      const sweeps = [runTenantLicenseNoticeEmails(effectiveAt, send), runTenantLicenseNoticeEmails(effectiveAt, send)];
      await Promise.race(sweeps).finally(release);
      const results = await Promise.all(sweeps);
      assert.deepEqual(results.sort((a, b) => a.retryable - b.retryable), [counts(), counts(0, 1)]);
      checkEmail(retry.messages, subject);
      // Advance well past the lease, but remain in the 72-hour warning window.
      sendAt = new Date(+effectiveAt + 3_600_000);
      assert.deepEqual(await runTenantLicenseNoticeEmails(sendAt, accepted.send), counts(1));
      assert.deepEqual(accepted.messages, retry.messages, "retry must reuse the same provider payload and key");
    } else {
      assert.deepEqual(await runTenantLicenseNoticeEmails(sendAt, accepted.send), counts(1));
    }
    const email = checkEmail(accepted.messages, subject);
    keys.add(email.idempotencyKey);
  }
  assert.equal(keys.size, warnings.length);
  console.log(`S3/S4: owner-only notices at exact UTC thresholds; concurrent sweeps sent once and retry reused its key (writer PID ${process.pid})`);
}

async function write() {
  await switchOnTwice(billingSince);
  await prisma.tenant.createMany({ data: [tenant, other].map((id) => ({ id, name: id, timeZone: "America/New_York" })) });
  await prisma.user.create({ data: { id: tenant, email: ownerAddress } });
  await prisma.tenantSubscription.create({ data: {
    id: sub, tenantId: tenant, planId: "plan_mensual_sandbox", startedByUserId: tenant,
    mode: "SANDBOX", status: "PENDING", externalReference: sub, mercadoPagoPreapprovalId: sub,
    mercadoPagoStatus: "authorized", authorizedAt: paidFrom, amount: 60000, currency: "ARS",
    frequency: 1, frequencyUnit: "MONTHS", trialGranted: false,
  } });
  assert.equal(await sync("1001", "approved", paidFrom), "applied");
  assert.deepEqual(await getTenantAccess(tenant, new Date(renewal.getTime() - 1)), { mode: "full", reason: "paid", endsAt: renewal });
  for (const { effectiveAt } of warnings) assert.deepEqual(await listCurrentOwnerLicenseNotices(tenant, tenant, effectiveAt), []);
  await whileCanceled(writeWarningNotices);
  assert.equal(await sync("1002", "rejected", first), "applied");
  await checkPanel(before(first), []);
  await checkPanel(first, [rejected]);
  const decline = captureEmails();
  assert.deepEqual(await runTenantLicenseNoticeEmails(first, decline.send), counts(1));
  checkEmail(decline.messages, "Se rechazó el pago de tu suscripción");
  await checkDeadline();
  await concurrentRetry();
  await checkDeadline();
  console.log(`S1/S4: two real row-lock waiters; retry preserved ${deadline.toISOString()} (writer PID ${process.pid})`);
  await checkTrial();
}

async function restart() {
  await checkDeadline();
  console.log(`S4: exact persisted deadline read in fresh process PID ${process.pid}`);
  const replay = captureEmails();
  // These notices are still eligible at the supplied times; a lack of sends must
  // come from persisted acceptance rather than the notices aging out.
  const { status } = await prisma.tenantSubscription.findUniqueOrThrow({ where: { id: sub } });
  await whileCanceled(async () => {
    for (const warning of warnings) {
      await checkPanel(warning.effectiveAt, [warning]);
      assert.deepEqual(await runTenantLicenseNoticeEmails(warning.effectiveAt, replay.send), counts());
    }
  });
  await prisma.tenantSubscription.update({ where: { id: sub }, data: { status } });
  await checkPanel(before(deadline), [rejected]);
  assert.deepEqual(await runTenantLicenseNoticeEmails(first, replay.send), counts());
  assert.deepEqual(replay.messages, []);
  await checkPanel(deadline, [rejected, expired]);
  const suspension = captureEmails();
  assert.deepEqual(await runTenantLicenseNoticeEmails(deadline, suspension.send), counts(1));
  checkEmail(suspension.messages, "Tu licencia está suspendida");
  console.log(`S3/S4: fresh process PID ${process.pid} skipped accepted deliveries and sent suspension at the grace deadline`);
  const recoveredAt = new Date(deadline.getTime() + 1);
  assert.equal(await sync("1002", "approved", recoveredAt, 2), "applied");
  assert.deepEqual(await getTenantAccess(tenant, recoveredAt), {
    mode: "full", reason: "paid", endsAt: addBillingPeriod(recoveredAt, 1, "MONTHS"), // approved past the margin: a full month from the approval
  });
  await checkPanel(recoveredAt, []);
  assert.deepEqual(await runTenantLicenseNoticeEmails(recoveredAt, replay.send), counts());
  assert.deepEqual(replay.messages, []);
  await checkReminderRetirement(tenant, other, recoveredAt);
  const gateway: Gateway = {
    createPreapproval: unexpected, getPreapproval: unexpected, cancelPreapproval: unexpected,
    searchPreapprovalsByReference: unexpected, searchAuthorizedPayments: unexpected, getAuthorizedPayment: unexpected,
    async getPayment(id) {
      assert.equal(id, "91002");
      return { id: 91002, status: "refunded", transaction_amount: 60000, transaction_amount_refunded: 60000 };
    },
  };
  assert.equal(await syncSubscriptionPayment("91002", "WEBHOOK", {}, { env, gateway, now: () => recoveredAt }), "applied");
  assert.deepEqual(await getTenantAccess(tenant, recoveredAt), suspended);
  // The refund suspends again: it needs its own notice, not the one already sent at the deadline.
  await checkPanel(recoveredAt, [{ kind: "SUSPENDED", effectiveAt: recoveredAt }]);
  const refund = captureEmails();
  assert.deepEqual(await runTenantLicenseNoticeEmails(recoveredAt, refund.send), counts(1));
  checkEmail(refund.messages, "Tu licencia está suspendida");
  assert.deepEqual(await getTenantAccess(other, recoveredAt), unrelated);
  console.log("S1/S4: verified approval reactivated access; full refund removed that coverage");
}

try {
  const [connection] = await prisma.$queryRaw<[{ name: string }]>`SELECT current_database() AS name`;
  assert.equal(connection.name, db);
  await (phase === "write" ? write() : restart());
} finally {
  await prisma.$disconnect();
}
