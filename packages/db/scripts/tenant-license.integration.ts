// Run only via test-tenant-license-integration.sh (disposable PostgreSQL).
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const db = process.env.LICENSE_PROBE_DB ?? "";
const phase = process.argv[2];
assert.match(db, /^hu030_[a-f0-9]{24}$/);
assert.match(process.env.DATABASE_URL ?? "", new RegExp(`^postgresql://postgres:[a-f0-9]{36}@127\\.0\\.0\\.1:[0-9]+/${db}$`));
assert.equal(process.env.NODE_ENV, "test");
assert.ok(phase === "write" || phase === "restart");
globalThis.fetch = async () => { throw new Error("Network fetch disabled in license probe"); };

const { prisma } = await import("../index");
const { getTenantAccess, syncAuthorizedPayment, syncSubscriptionPayment } = await import("../domain/subscriptions");
type Gateway = import("../domain/subscriptionsGateway").ArziumMercadoPagoGateway;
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
  assert.deepEqual(await getTenantAccess(tenant, new Date(first.getTime() - 1)), suspended);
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

async function write() {
  await prisma.tenant.createMany({ data: [tenant, other].map((id) => ({ id, name: id, timeZone: "America/New_York" })) });
  await prisma.user.create({ data: { id: tenant, email: "owner@example.test" } });
  await prisma.tenantSubscription.create({ data: {
    id: sub, tenantId: tenant, planId: "plan_mensual_sandbox", startedByUserId: tenant,
    mode: "SANDBOX", status: "PENDING", externalReference: sub, mercadoPagoPreapprovalId: sub,
    mercadoPagoStatus: "authorized", authorizedAt: paidFrom, amount: 60000, currency: "ARS",
    frequency: 1, frequencyUnit: "MONTHS", trialGranted: false,
  } });
  assert.equal(await sync("1001", "approved", paidFrom), "applied");
  assert.deepEqual(await getTenantAccess(tenant, new Date(renewal.getTime() - 1)), { mode: "full", reason: "paid", endsAt: renewal });
  assert.equal(await sync("1002", "rejected", first), "applied");
  await checkDeadline();
  await concurrentRetry();
  await checkDeadline();
  console.log(`S1/S4: two real row-lock waiters; retry preserved ${deadline.toISOString()} (writer PID ${process.pid})`);
}

async function restart() {
  await checkDeadline();
  console.log(`S4: exact persisted deadline read in fresh process PID ${process.pid}`);
  const recoveredAt = new Date(deadline.getTime() + 1);
  assert.equal(await sync("1002", "approved", recoveredAt, 2), "applied");
  assert.deepEqual(await getTenantAccess(tenant, recoveredAt), {
    mode: "full", reason: "paid", endsAt: new Date("2026-12-01T05:00:00Z"),
  });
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
