import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ gcalTenants: vi.fn(), schedule: vi.fn(), reconcile: vi.fn(), expire: vi.fn(), error: vi.fn(), digest: vi.fn(), purge: vi.fn(), aiTenants: vi.fn(), aiCutoff: vi.fn(), clearSessions: vi.fn(), cleanupTenants: vi.fn(), serviceReminders: vi.fn(), prep: vi.fn(), gcal: vi.fn(), mpRefresh: vi.fn(), info: vi.fn(), connected: vi.fn(), pending: vi.fn(), warn: vi.fn(), subs: vi.fn(), refunds: vi.fn() }));
vi.mock("node-cron", () => ({ default: { schedule: mocks.schedule } }));
const outbox = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn(), update: vi.fn(), updateMany: vi.fn(), resolveScope: vi.fn() }));
const agenda = vi.hoisted(() => ({ findFirst: vi.fn() }));
const botStatus = vi.hoisted(() => ({ findMany: vi.fn() }));
const deliveryDb = vi.hoisted(() => ({ transaction: vi.fn(), queryRaw: vi.fn() }));
vi.mock("@nutri-bot/db", () => ({ prisma: {
  outboundMessage: outbox, agenda, botStatus, $transaction: deliveryDb.transaction,
} }));

function mockDeliveryTransaction() {
  deliveryDb.queryRaw.mockResolvedValue([{ locked: true }]);
  deliveryDb.transaction.mockImplementation(async (run) => run({ $queryRaw: deliveryDb.queryRaw, outboundMessage: outbox }));
}

function expectDeliveryLock(call: number, tenantId: string, messageId: string) {
  expect(deliveryDb.queryRaw).toHaveBeenNthCalledWith(call, expect.any(Array), JSON.stringify(["nutri-bot:outbox", tenantId, messageId]));
  expect(deliveryDb.queryRaw.mock.calls[call - 1]?.[0].join("?")).toMatch(/pg_try_advisory_xact_lock\(hashtextextended\(\?::text, 0\)\)/);
}
vi.mock("@nutri-bot/db/domain/legacySchedulingScope", () => ({ resolveLegacySchedulingScope: outbox.resolveScope }));
const license = vi.hoisted(() => ({ access: vi.fn(), prepare: vi.fn() }));
const sweepLicenseNotices = vi.hoisted(() => vi.fn());
const syncBillingSwitch = vi.hoisted(() => vi.fn());
vi.mock("@nutri-bot/db/domain", () => ({
  runTenantLicenseNoticeEmails: sweepLicenseNotices,
  syncSubscriptionBillingSwitch: syncBillingSwitch,
  getTenantAccess: (...args: unknown[]) => license.access(...args) ?? { mode: "full", reason: "not_enrolled" },
  prepareQueuedReminder: license.prepare,
  reconcilePendingPayments: mocks.reconcile, expireStalePendingPayments: mocks.expire,
  enqueueServiceReminders: mocks.serviceReminders,
  enqueuePrepInstructions: mocks.prep,
  enqueueAfterHoursDigest: mocks.digest,
  purgeExpiredBotAiQuestions: mocks.purge,
  purgeExpiredBotAiQuestionsForTenant: mocks.purge,
  listTenantsWithExpiredBotAiQuestions: mocks.aiTenants,
  botAiRetentionCutoff: mocks.aiCutoff,
  clearExpiredConversationText: mocks.clearSessions,
  listTenantsWithExpiredConversationText: mocks.cleanupTenants,
  refreshMercadoPagoAccountToken: mocks.mpRefresh,
  listConnectedMercadoPagoTenants: mocks.connected,
  listTenantsWithPendingMercadoPagoPayments: mocks.pending,
  reconcileOpenSubscriptions: mocks.subs,
  reconcileSubscriptionRefunds: mocks.refunds,
}));
// HU-028b: Google Calendar sale del barrel general (subpath propio).
vi.mock("@nutri-bot/db/domain/googleCalendar", () => ({
  listConnectedGoogleCalendarTenants: mocks.gcalTenants,
  syncGoogleCalendar: mocks.gcal,
}));
vi.mock("./ai/runtime", () => ({ getBotAiConfig: () => ({ limits: { retentionDays: 90 } }) }));
vi.mock("./whatsapp", () => ({ sendDocument: vi.fn(), sendText: vi.fn() }));

vi.mock("./env", () => ({ env: { pollIntervalMs: 4000 } }));
vi.mock("./logger", () => ({ logger: { info: mocks.info, warn: mocks.warn, error: mocks.error } }));
import { runGoogleCalendarSync, runServiceReminders, runStartupJobs, runSubscriptionBillingSwitch, runSubscriptionReconciliation, runSubscriptionRefundCheck, startCron, startOutboxConsumer } from "./workers";
import { sendDocument, sendText } from "./whatsapp";
import { OUTBOX_INCLUDE } from "./outbound-payload";

describe("license notice cron (HU-030)", () => {
  it("runs the DB sweep without a WhatsApp tenant or transport", async () => {
    vi.resetAllMocks();
    vi.stubEnv("AUTH_URL", "https://panel.example.test");
    vi.stubEnv("ARZIUM_RESEND_API_KEY", "test-key");
    vi.stubEnv("ARZIUM_LICENSE_NOTICE_FROM", "test@example.test");
    const request = vi.fn().mockRejectedValue(new Error("Live provider not allowed"));
    vi.stubGlobal("fetch", request);
    vi.useFakeTimers();
    const at = new Date("2026-12-06T06:00:00Z");
    vi.setSystemTime(at);
    try {
      sweepLicenseNotices.mockResolvedValue({ nextCursor: null });
      startCron();
      const jobs = mocks.schedule.mock.calls.filter(([expr]) => expr === "*/2 * * * *");
      expect(jobs).toHaveLength(1);
      await jobs[0]![1]();
      expect(sweepLicenseNotices).toHaveBeenCalledTimes(1);
      expect(sweepLicenseNotices).toHaveBeenCalledWith(at, expect.any(Function), {
        regularizationLink: "https://panel.example.test/ajustes/suscripcion",
      });
      expect(botStatus.findMany).not.toHaveBeenCalled();
      expect(outbox.resolveScope).not.toHaveBeenCalled();
      expect(sendText).not.toHaveBeenCalled();
      expect(sendDocument).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe("interruptor del cobro (HU-036)", () => {
  beforeEach(() => vi.resetAllMocks());
  const FAILED = [["Error registrando si el cobro está prendido"]];

  it("loguea solo si cambió, y si falla no propaga ni muestra el error crudo", async () => {
    syncBillingSwitch.mockResolvedValueOnce("unchanged").mockResolvedValueOnce("enabled").mockRejectedValueOnce(new Error("postgres://secret"));
    for (let run = 0; run < 3; run++) await expect(runSubscriptionBillingSwitch()).resolves.toBeUndefined();
    expect(syncBillingSwitch.mock.calls).toEqual([[], [], []]);
    expect(mocks.info.mock.calls).toEqual([[{ result: "enabled" }, "Cobro de suscripciones"]]);
    expect(mocks.error.mock.calls).toEqual(FAILED);
  });

  it("al arrancar es lo primero; si falla, el resto corre igual", async () => {
    syncBillingSwitch.mockRejectedValue(new Error("db down"));
    await runStartupJobs();
    expect(mocks.error.mock.calls[0]).toEqual(FAILED[0]);
    expect(syncBillingSwitch.mock.invocationCallOrder[0]).toBeLessThan(mocks.connected.mock.invocationCallOrder[0]!);
    expect(mocks.subs).toHaveBeenCalledTimes(1);
  });

  it("cada 2 minutos corre antes que los avisos de licencia, y si falla los avisos salen igual", async () => {
    vi.stubEnv("AUTH_URL", "https://panel.example.test");
    vi.stubEnv("ARZIUM_RESEND_API_KEY", "test-key");
    vi.stubEnv("ARZIUM_LICENSE_NOTICE_FROM", "test@example.test");
    try {
      sweepLicenseNotices.mockResolvedValue({ nextCursor: null });
      syncBillingSwitch.mockRejectedValue(new Error("db down"));
      startCron();
      const [job, ...others] = mocks.schedule.mock.calls.filter(([expr]) => expr === "*/2 * * * *");
      expect(others).toEqual([]);
      await job![1]();
      expect(mocks.error.mock.calls).toEqual(FAILED);
      expect(sweepLicenseNotices).toHaveBeenCalledTimes(1);
      expect(syncBillingSwitch.mock.invocationCallOrder[0]).toBeLessThan(sweepLicenseNotices.mock.invocationCallOrder[0]!);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("outbox bound to a WhatsApp connection", () => {
  it("fails closed when the bound tenant has no primary agenda, without looking up the legacy installation", async () => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    try {
      agenda.findFirst.mockResolvedValue(null);
      const sendText = vi.fn();
      const sendDocument = vi.fn();
      const stop = startOutboxConsumer({ tenantId: "a", sendText, sendDocument });
      await vi.advanceTimersByTimeAsync(4800);
      stop();
      await vi.advanceTimersByTimeAsync(8000);
      expect(agenda.findFirst.mock.calls).toEqual([[expect.objectContaining({ where: { tenantId: "a", isPrimary: true } })]]);
      expect(outbox.resolveScope).not.toHaveBeenCalled();
      expect(outbox.findMany).not.toHaveBeenCalled();
      expect(outbox.findFirst).not.toHaveBeenCalled();
      expect(outbox.update).not.toHaveBeenCalled();
      expect(outbox.updateMany).not.toHaveBeenCalled();
      expect(sendText).not.toHaveBeenCalled();
      expect(sendDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves A pending if disconnected and sends B only through its own transport, even for the same JID", async () => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    try {
      mockDeliveryTransaction();
      const jid = "shared-jid";
      const rows = {
        a: { id: "a-row", tenantId: "a", attempts: 0, kind: "MANUAL", body: "A", toJid: jid },
        b: { id: "b-row", tenantId: "b", attempts: 0, kind: "MANUAL", body: "B", toJid: jid },
      };
      const disconnected = vi.fn().mockRejectedValue(new Error("WhatsApp no está conectado"));
      const connected = vi.fn().mockResolvedValue(undefined);
      agenda.findFirst.mockImplementation(async ({ where }) => ({ id: `${where.tenantId}-agenda`, tenantId: where.tenantId }));
      outbox.findMany.mockImplementation(async ({ where }) => {
        const tenantId: unknown = where.OR?.[0]?.tenantId;
        const row = tenantId === "a" || tenantId === "b" ? rows[tenantId] : undefined;
        return row ? [{ id: row.id }] : [];
      });
      outbox.findFirst.mockImplementation(async ({ where }) => Object.values(rows).find(row => row.id === where.id));
      outbox.updateMany.mockResolvedValue({ count: 1 });
      startOutboxConsumer({ tenantId: "a", sendText: disconnected, sendDocument: vi.fn() });
      startOutboxConsumer({ tenantId: "b", sendText: connected, sendDocument: vi.fn() });
      await vi.advanceTimersByTimeAsync(4800);
      expect(outbox.resolveScope).not.toHaveBeenCalled();
      expectDeliveryLock(1, "a", "a-row");
      expectDeliveryLock(2, "b", "b-row");
      expect(disconnected.mock.calls).toEqual([[jid, "A"]]);
      expect(connected.mock.calls).toEqual([[jid, "B"]]);
      expect(sendText).not.toHaveBeenCalled();
      expect(sendDocument).not.toHaveBeenCalled();
      expect(outbox.update).not.toHaveBeenCalled();
      expect(outbox.updateMany.mock.calls).toEqual([[expect.objectContaining({
        where: expect.objectContaining({ id: "b-row" }),
        data: expect.objectContaining({ status: "SENT" }),
      })]]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("licensed outbox dispatch", () => {
  it.each(["suspended", "unavailable"])("keeps A pending (%s) while B sends, then retires only A's stale reminder", async (state) => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    const now = new Date("2026-10-15T13:00:00Z");
    vi.setSystemTime(now);
    mockDeliveryTransaction();
    agenda.findFirst.mockImplementation(async ({ where }) => ({ id: `${where.tenantId}-agenda`, tenantId: where.tenantId }));
    const rows = {
      a: { id: "a", tenantId: "a", attempts: 0, kind: "REMINDER", body: "old", toJid: "same" },
      b: { id: "b", tenantId: "b", attempts: 0, kind: "MANUAL", body: "B", toJid: "same" },
    };
    let suspended = true;
    license.access.mockImplementation(async (tenantId: string) => {
      if (tenantId === "a" && suspended) {
        if (state === "unavailable") throw new Error("lookup failed");
        return { mode: "read_only", reason: "suspended" };
      }
      return { mode: "full", reason: "paid" };
    });
    license.prepare.mockResolvedValue(null);
    outbox.findMany.mockImplementation(async ({ where }) => {
      const tenantId = where.OR[0].tenantId as keyof typeof rows;
      return [{ id: rows[tenantId].id }];
    });
    outbox.findFirst.mockImplementation(async ({ where }) => rows[where.id as keyof typeof rows]);
    outbox.updateMany.mockResolvedValue({ count: 1 });
    const a = vi.fn();
    const b = vi.fn();
    const stopA = startOutboxConsumer({ tenantId: "a", sendText: a, sendDocument: a });
    const stopB = startOutboxConsumer({ tenantId: "b", sendText: b, sendDocument: b });
    try {
      await vi.advanceTimersByTimeAsync(4800);
      expect(a).not.toHaveBeenCalled();
      expect(b.mock.calls).toEqual([["same", "B"]]);
      expect(outbox.updateMany.mock.calls).toEqual([[expect.objectContaining({ where: expect.objectContaining({ id: "b" }), data: expect.objectContaining({ status: "SENT" }) })]]);
      expect(license.prepare).not.toHaveBeenCalled();
      stopB();
      suspended = false;
      await vi.advanceTimersByTimeAsync(4000);
      expect(a).not.toHaveBeenCalled();
      expect(license.access).toHaveBeenCalledWith("a", new Date(now.getTime() + 8000), expect.objectContaining({ outboundMessage: expect.anything() }));
      expect(license.prepare).toHaveBeenCalledWith(expect.anything(), { tenantId: "a" }, rows.a, expect.any(Date));
      expect(outbox.updateMany).toHaveBeenLastCalledWith({
        where: expect.objectContaining({ id: "a", attempts: 0, status: "PENDING", OR: expect.arrayContaining([{ tenantId: "a" }]) }),
        data: expect.objectContaining({ status: "FAILED" }),
      });
      expect(outbox.updateMany.mock.lastCall?.[0].data).not.toHaveProperty("attempts");

      const current = { ...rows.a, id: "a-current", kind: "CONFIRMATION_REQUEST" };
      outbox.findMany.mockResolvedValueOnce([{ id: current.id }]);
      outbox.findFirst.mockResolvedValueOnce(current);
      license.prepare.mockResolvedValueOnce({ body: "Current confirmation" });
      await vi.advanceTimersByTimeAsync(4000);
      expect(a.mock.calls).toEqual([["same", "Current confirmation"]]);

      outbox.findMany.mockResolvedValueOnce([{ id: "a-prep" }]);
      outbox.findFirst.mockResolvedValueOnce({ ...rows.a, id: "a-prep", kind: "PREP_INSTRUCTIONS" });
      license.prepare.mockResolvedValueOnce(null);
      await vi.advanceTimersByTimeAsync(4000);
      expect(a).toHaveBeenCalledTimes(1);
      expect(outbox.updateMany).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }));
      outbox.updateMany.mock.calls.pop();
      expect(outbox.updateMany).toHaveBeenLastCalledWith({
        where: expect.objectContaining({ id: current.id, status: "PENDING", OR: expect.arrayContaining([{ tenantId: "a" }]) }),
        data: expect.objectContaining({ status: "SENT", attempts: { increment: 1 } }),
      });
    } finally {
      stopA();
      stopB();
      vi.useRealTimers();
    }
  });
});

describe("outbox consumer stop", () => {
  it("does not send a payload fetched after stop or consume another poll", async () => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    try {
      mockDeliveryTransaction();
      agenda.findFirst.mockResolvedValue({ id: "a-agenda", tenantId: "a" });
      outbox.findMany.mockResolvedValue([{ id: "m" }]);
      let release!: (row: unknown) => void;
      outbox.findFirst.mockReturnValue(new Promise((resolve) => { release = resolve; }));
      const sendText = vi.fn();
      const sendDocument = vi.fn();
      const stop = startOutboxConsumer({ tenantId: "a", sendText, sendDocument });
      await vi.advanceTimersByTimeAsync(4000);
      expect(outbox.findFirst).toHaveBeenCalledTimes(1);
      stop();
      release({ id: "m", attempts: 0, kind: "MANUAL", body: "synthetic", toJid: "synthetic" });
      await vi.advanceTimersByTimeAsync(8000);
      expect(outbox.findMany).toHaveBeenCalledTimes(1);
      expect(outbox.updateMany).not.toHaveBeenCalled();
      expect(sendText).not.toHaveBeenCalled();
      expect(sendDocument).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("single legacy outbox consumer", () => {
  const tenantId = "legacy-tenant";
  const appointment = { appointment: { tenantId } };
  const plan = { plan: { tenantId } };
  const report = { anthropometricReport: { tenantId } };
  const scope = { status: "PENDING", OR: [{ tenantId }, { tenantId: null, AND: [
    { OR: [appointment, plan, report] },
    { OR: [{ appointmentId: null }, appointment] },
    { OR: [{ planId: null }, plan] },
    { OR: [{ anthropometricReportId: null }, report] },
  ] }] };
  const row = { id: "msg", attempts: 0, kind: "MANUAL", body: "fresh text", toJid: "synthetic-jid" };

  let stop: () => void;
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    outbox.resolveScope.mockResolvedValue({ scope: { tenantId } });
    mockDeliveryTransaction();
    outbox.findMany.mockResolvedValue([row]);
    outbox.findFirst.mockResolvedValue(row);
    outbox.updateMany.mockResolvedValue({ count: 1 });
    stop = startOutboxConsumer({ tenantId: "legacy-tenant", sendText, sendDocument });
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });
  const poll = () => vi.advanceTimersByTimeAsync(4800);

  it("fails closed without a verified original installation", async () => {
    outbox.resolveScope.mockRejectedValue(new Error("original agenda missing"));
    await poll();
    expect(outbox.resolveScope).toHaveBeenCalledTimes(1);
    expect(agenda.findFirst).not.toHaveBeenCalled();
    expect(outbox.findMany).not.toHaveBeenCalled();
    expect(outbox.findFirst).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
    expect(sendDocument).not.toHaveBeenCalled();
    expect(outbox.update).not.toHaveBeenCalled();
    expect(outbox.updateMany).not.toHaveBeenCalled();
  });

  it("skips a row locked by another process without reading its payload, writing, or sending", async () => {
    deliveryDb.queryRaw.mockResolvedValue([{ locked: false }]);
    await poll();
    expect(outbox.findMany).toHaveBeenCalledTimes(1);
    expect(deliveryDb.transaction).toHaveBeenCalledTimes(1);
    expect(deliveryDb.queryRaw).toHaveBeenCalledTimes(1);
    expectDeliveryLock(1, tenantId, row.id);
    expect(outbox.findFirst).not.toHaveBeenCalled();
    expect(outbox.updateMany).not.toHaveBeenCalled();
    expect(outbox.update).not.toHaveBeenCalled();
    expect(sendText).not.toHaveBeenCalled();
    expect(sendDocument).not.toHaveBeenCalled();
  });

  it("keeps the transaction open through the send and write, then releases it before batch spacing", async () => {
    let finishSend!: () => void;
    let active = false;
    const findFirst = vi.fn((args: unknown) => outbox.findFirst(args));
    const updateMany = vi.fn((args: unknown) => outbox.updateMany(args));
    deliveryDb.transaction.mockImplementation(async (run) => {
      active = true;
      try {
        return await run({ $queryRaw: deliveryDb.queryRaw, outboundMessage: { findFirst, updateMany } });
      } finally {
        active = false;
      }
    });
    outbox.findMany.mockResolvedValue([row, { id: "next" }]);
    outbox.findFirst.mockResolvedValueOnce(row).mockResolvedValue(null);
    vi.mocked(sendText).mockImplementation(() => new Promise<void>((resolve) => { finishSend = resolve; }));
    await vi.advanceTimersByTimeAsync(4000);
    const duringSend = { active, reads: findFirst.mock.calls.length, writes: outbox.updateMany.mock.calls.length };
    finishSend?.();
    await vi.advanceTimersByTimeAsync(799);
    const beforeSpacingEnds = { active, writes: updateMany.mock.calls.length, transactions: deliveryDb.transaction.mock.calls.length };
    await vi.advanceTimersByTimeAsync(1);
    expect(duringSend).toEqual({ active: true, reads: 1, writes: 0 });
    expect(beforeSpacingEnds).toEqual({ active: false, writes: 1, transactions: 1 });
    expect(deliveryDb.transaction).toHaveBeenCalledTimes(2);
    expect(vi.mocked(sendText).mock.calls).toEqual([[row.toJid, row.body]]);
  });

  it("filters before taking the ordered batch; skips rows that no longer match without sending or writing", async () => {
    outbox.findFirst.mockResolvedValue(null);
    await poll();
    expect(outbox.findMany.mock.calls).toEqual([[{ where: scope, orderBy: { createdAt: "asc" }, take: 5, select: { id: true } }]]);
    expect(outbox.findFirst.mock.calls).toEqual([[{ where: { ...scope, id: row.id }, include: OUTBOX_INCLUDE }]]);
    expect(sendText).not.toHaveBeenCalled();
    expect(sendDocument).not.toHaveBeenCalled();
    expect(outbox.update).not.toHaveBeenCalled();
    expect(outbox.updateMany).not.toHaveBeenCalled();
  });

  it.each(["text", "document"])("dispatches current %s payload and scopes the success write", async (type) => {
    const pdfData = Buffer.from("pdf");
    if (type === "document") outbox.findFirst.mockResolvedValue({ ...row, kind: "PLAN_PDF", plan: { pdfData, pdfFileName: "plan.pdf" } });
    await poll();
    if (type === "document") {
      expect(vi.mocked(sendDocument).mock.calls).toEqual([[row.toJid, pdfData, "plan.pdf"]]);
      expect(sendText).not.toHaveBeenCalled();
    } else {
      expect(vi.mocked(sendText).mock.calls).toEqual([[row.toJid, row.body]]);
      expect(sendDocument).not.toHaveBeenCalled();
    }
    expect(outbox.update).not.toHaveBeenCalled();
    expect(outbox.updateMany.mock.calls).toEqual([[{ where: { ...scope, id: row.id, attempts: 0 }, data: {
      status: "SENT", sentAt: expect.any(Date), attempts: { increment: 1 }, lastError: null,
    } }]]);
  });

  it.each([[0, "PENDING"], [4, "FAILED"]])("scopes provider failures and preserves retries from attempt %d", async (attempts, status) => {
    outbox.findFirst.mockResolvedValue({ ...row, attempts });
    vi.mocked(sendText).mockRejectedValue(new Error("provider error"));
    await poll();
    expect(vi.mocked(sendText).mock.calls).toEqual([[row.toJid, row.body]]);
    expect(sendDocument).not.toHaveBeenCalled();
    expect(outbox.update).not.toHaveBeenCalled();
    expect(outbox.updateMany.mock.calls).toEqual([[{ where: { ...scope, id: row.id, attempts }, data: {
      status, attempts: attempts + 1, lastError: "provider error",
    } }]]);
  });

  it("pauses on a disconnected provider without writing attempts or dispatching the next row", async () => {
    outbox.findMany.mockResolvedValue([row, { id: "next" }]);
    vi.mocked(sendText).mockRejectedValue(new Error("WhatsApp no está conectado"));
    await poll();
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendDocument).not.toHaveBeenCalled();
    expect(outbox.findFirst).toHaveBeenCalledTimes(1);
    expect(outbox.updateMany).not.toHaveBeenCalled();
    expect(outbox.update).not.toHaveBeenCalled();
  });
});

describe("payment cron without Baileys or database", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-01T12:00:00Z"));
    outbox.resolveScope.mockResolvedValue({ scope: { tenantId: "legacy-tenant" } });
    mocks.reconcile.mockResolvedValue({ processed: 1, failed: 0 });
    mocks.connected.mockResolvedValue([{ tenantId: "legacy-tenant" }]);
    mocks.pending.mockResolvedValue([]);
  });
  it("reconciles and expires every minute, not only on five-minute boundaries", async () => {
    vi.setSystemTime(new Date("2026-10-01T12:01:00Z"));
    startCron();
    expect(mocks.schedule.mock.calls[0]?.[0]).toBe("* * * * *");
    await mocks.schedule.mock.calls[0]?.[1]();
    expect(mocks.reconcile).toHaveBeenCalledTimes(1);
    expect(mocks.expire).toHaveBeenCalledTimes(1);
    expect(mocks.reconcile.mock.invocationCallOrder[0]).toBeLessThan(mocks.expire.mock.invocationCallOrder[0]!);
    // HU-028a: conciliación y vencimiento con los consultorios de Mercado Pago (no getConversationTenant()).
    expect(mocks.reconcile.mock.calls[0]?.[0]).toEqual({ tenantId: "legacy-tenant" });
    expect(mocks.expire).toHaveBeenCalledWith({ tenantId: "legacy-tenant" });
    expect(outbox.resolveScope).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
  it("HU-028a: recorre la unión deduplicada de conectados y con pendientes, en orden estable", async () => {
    mocks.connected.mockResolvedValue([{ tenantId: "a" }, { tenantId: "b" }]);
    mocks.pending.mockResolvedValue([{ tenantId: "b" }, { tenantId: "c" }]);
    startCron();
    await mocks.schedule.mock.calls[0]?.[1]();
    expect(mocks.reconcile.mock.calls.map((c) => c[0])).toEqual([{ tenantId: "a" }, { tenantId: "b" }, { tenantId: "c" }]);
    expect(mocks.expire.mock.calls.map((c) => c[0])).toEqual([{ tenantId: "a" }, { tenantId: "b" }, { tenantId: "c" }]);
    expect(outbox.resolveScope).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
  it("HU-028a: una falla en B no frena a A; failed > 0 en B no vence B pero sí A", async () => {
    mocks.connected.mockResolvedValue([{ tenantId: "b" }, { tenantId: "a" }, { tenantId: "c" }]);
    mocks.reconcile.mockImplementation(async (t: { tenantId: string }) => {
      if (t.tenantId === "b") throw new Error("Authorization: Bearer secreto-b");
      if (t.tenantId === "c") return { processed: 0, failed: 1, skipped: 0 };
      return { processed: 1, failed: 0, skipped: 0 };
    });
    startCron();
    await expect(mocks.schedule.mock.calls[0]?.[1]()).resolves.toBeUndefined();
    expect(mocks.reconcile).toHaveBeenCalledTimes(3);
    expect(mocks.expire.mock.calls.map((c) => c[0])).toEqual([{ tenantId: "a" }]);
    expect(mocks.error).toHaveBeenCalledWith({ tenantId: "b" }, "Error en conciliación Mercado Pago");
    expect(mocks.info).toHaveBeenCalledWith({ tenantId: "a", processed: 1, failed: 0, skipped: 0 }, "Conciliación Mercado Pago");
    expect(JSON.stringify([...mocks.error.mock.calls, ...mocks.info.mock.calls])).not.toContain("secreto");
    vi.useRealTimers();
  });
  it("HU-028a: el aviso por pago fallido lleva el consultorio", async () => {
    mocks.reconcile.mockImplementation(async (_t: unknown, onError: (id: string) => void) => {
      onError("pay-1");
      return { processed: 0, failed: 1, skipped: 0 };
    });
    startCron();
    await mocks.schedule.mock.calls[0]?.[1]();
    expect(mocks.warn).toHaveBeenCalledWith({ tenantId: "legacy-tenant", paymentId: "pay-1" }, "Error conciliando pago de Mercado Pago");
    vi.useRealTimers();
  });
  it("does not expire reservations when a payment lookup fails", async () => {
    mocks.reconcile.mockResolvedValue({ processed: 0, failed: 1 });
    startCron();
    await mocks.schedule.mock.calls[0]?.[1]();
    expect(mocks.expire).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
  it("contains provider errors and releases the overlap guard", async () => {
    mocks.reconcile.mockRejectedValueOnce(new Error("offline"));
    startCron();
    const tick = mocks.schedule.mock.calls[0]?.[1];
    await expect(tick()).resolves.toBeUndefined();
    await tick();
    expect(mocks.reconcile).toHaveBeenCalledTimes(2);
    expect(mocks.error).toHaveBeenCalled();
    vi.useRealTimers();
  });
  it("skips overlapping ticks", async () => {
    let finish!: (result: { processed: number; failed: number }) => void;
    mocks.reconcile.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    startCron();
    const tick = mocks.schedule.mock.calls[0]?.[1];
    const first = tick();
    await tick();
    // El primero espera las listas de consultorios antes de llamar al dominio.
    await vi.waitFor(() => expect(mocks.reconcile).toHaveBeenCalledTimes(1));
    finish({ processed: 0, failed: 0 });
    await first;
    vi.useRealTimers();
  });
});

describe("after-hours digest cron (HU-011)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    botStatus.findMany.mockResolvedValue([{ tenantId: "legacy-tenant" }]);
  });
  it("is the last schedule, runs every minute and calls enqueueAfterHoursDigest once per tick", async () => {
    mocks.digest.mockResolvedValue({ digested: 2, outboundId: "out1" });
    startCron();
    const last = mocks.schedule.mock.calls.at(-1)!;
    expect(last[0]).toBe("* * * * *");
    await last[1]();
    expect(mocks.digest).toHaveBeenCalledTimes(1);
    expect(mocks.digest).toHaveBeenCalledWith({ tenantId: "legacy-tenant" });
    // La conciliación de pagos sigue siendo la primera.
    expect(mocks.schedule.mock.calls.length).toBeGreaterThan(1);
  });
  it("contains errors and releases the flag for the next tick", async () => {
    mocks.digest.mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce({ digested: 0, outboundId: null });
    startCron();
    const tick = mocks.schedule.mock.calls.at(-1)![1];
    await expect(tick()).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalled();
    await tick();
    expect(mocks.digest).toHaveBeenCalledTimes(2);
  });
  it("skips overlapping ticks", async () => {
    let finish!: (r: { digested: number; outboundId: null }) => void;
    mocks.digest.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    startCron();
    const tick = mocks.schedule.mock.calls.at(-1)![1];
    const first = tick();
    await tick();
    await vi.waitFor(() => expect(mocks.digest).toHaveBeenCalledTimes(1));
    finish({ digested: 0, outboundId: null });
    await first;
  });
});

describe("bot AI retention cron (HU-012)", () => {
  const cutoff = new Date("2026-07-04T12:00:00Z");
  const tenants = [{ tenantId: "no-status" }, { tenantId: "stopped" }];
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.aiCutoff.mockReturnValue(cutoff);
    mocks.aiTenants.mockResolvedValue(tenants);
  });
  it("runs daily at 04:30 with the configured retention, before the digest", async () => {
    mocks.purge.mockResolvedValue(3);
    startCron();
    const idx = mocks.schedule.mock.calls.findIndex((c) => c[0] === "30 4 * * *");
    expect(idx).toBeGreaterThan(0);
    expect(idx).toBe(mocks.schedule.mock.calls.length - 2);
    await mocks.schedule.mock.calls[idx]![1]();
    expect(mocks.aiCutoff.mock.calls).toEqual([[90]]);
    expect(mocks.aiTenants.mock.calls).toEqual([[cutoff]]);
    expect(mocks.purge.mock.calls).toEqual(tenants.map(tenant => [tenant, cutoff]));
    expect(botStatus.findMany).not.toHaveBeenCalled();
  });
  it("isolates a tenant error, does not log the raw error, and retries next tick", async () => {
    mocks.purge.mockRejectedValueOnce(new Error("private query details")).mockResolvedValue(0);
    startCron();
    const tick = mocks.schedule.mock.calls.find((c) => c[0] === "30 4 * * *")![1];
    await expect(tick()).resolves.toBeUndefined();
    expect(mocks.purge.mock.calls).toEqual(tenants.map(tenant => [tenant, cutoff]));
    expect(mocks.error.mock.calls).toEqual([[tenants[0], "Error borrando preguntas a la IA vencidas"]]);
    expect(mocks.info).not.toHaveBeenCalled();
    await tick();
    expect(mocks.purge.mock.calls).toEqual([...tenants, ...tenants].map(tenant => [tenant, cutoff]));
  });
  it("releases the overlap guard after discovery fails without deleting anything", async () => {
    mocks.aiTenants.mockRejectedValueOnce(new Error("private query details"));
    mocks.purge.mockResolvedValue(0);
    startCron();
    const tick = mocks.schedule.mock.calls.find((c) => c[0] === "30 4 * * *")![1];
    await expect(tick()).resolves.toBeUndefined();
    expect(mocks.purge).not.toHaveBeenCalled();
    expect(mocks.error.mock.calls).toEqual([["Error borrando preguntas a la IA vencidas"]]);
    await tick();
    expect(mocks.purge.mock.calls).toEqual(tenants.map(tenant => [tenant, cutoff]));
  });
});

describe("expired session text cleanup cron (HU-012/HU-013)", () => {
  const tenants = [{ tenantId: "no-status" }, { tenantId: "stopped" }];
  const now = new Date("2026-11-20T12:05:00Z");
  const cutoff = new Date(now.getTime() - 20 * 60_000);
  const tick = () => mocks.schedule.mock.calls.filter((c) => c[0] === "*/5 * * * *").at(-1)![1]();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(now);
    mocks.cleanupTenants.mockResolvedValue(tenants);
    mocks.clearSessions.mockResolvedValue(0);
    startCron();
  });
  afterEach(() => vi.useRealTimers());

  it("runs every 5 minutes with one cutoff and no WhatsApp intent lookup", async () => {
    mocks.clearSessions.mockResolvedValueOnce(1);
    await tick();
    expect(mocks.cleanupTenants.mock.calls).toEqual([[cutoff]]);
    expect(mocks.clearSessions.mock.calls).toEqual(tenants.map((tenant) => [tenant, cutoff]));
    expect(botStatus.findMany).not.toHaveBeenCalled();
    expect(mocks.info.mock.calls).toEqual([[{ ...tenants[0], n: 1 }, "Texto de sesiones vencidas borrado"]]);
  });
  it("isolates a tenant failure and retries on the next tick", async () => {
    mocks.clearSessions.mockRejectedValueOnce(new Error("db down"));
    await expect(tick()).resolves.toBeUndefined();
    expect(mocks.error.mock.calls).toEqual([[tenants[0], "Error borrando el texto de sesiones vencidas"]]);
    expect(mocks.clearSessions.mock.calls).toEqual(tenants.map((tenant) => [tenant, cutoff]));
    await tick();
    expect(mocks.clearSessions).toHaveBeenCalledTimes(4);
  });
  it("skips a concurrent tick while tenant discovery is pending", async () => {
    let finish!: (value: typeof tenants) => void;
    mocks.cleanupTenants.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const first = tick();
    try {
      await tick();
      expect(mocks.cleanupTenants).toHaveBeenCalledTimes(1);
      expect(mocks.clearSessions).not.toHaveBeenCalled();
    } finally {
      finish?.(tenants);
      await first;
    }
    expect(mocks.clearSessions).toHaveBeenCalledTimes(2);
  });
});

describe("service reminders cron (HU-014)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    botStatus.findMany.mockResolvedValue([{ tenantId: "legacy-tenant" }]);
  });
  const remindersTick = () => mocks.schedule.mock.calls.filter((c) => c[0] === "*/5 * * * *")[0]![1];

  it("runs every 5 minutes and calls enqueueServiceReminders once per tick", async () => {
    mocks.serviceReminders.mockResolvedValue({ reminders: 1, confirmations: 1 });
    startCron();
    // Dos crons */5: recordatorios (HU-014) y limpieza de sesiones (HU-012/013), en ese orden.
    expect(mocks.schedule.mock.calls.filter((c) => c[0] === "*/5 * * * *")).toHaveLength(2);
    await remindersTick()();
    expect(mocks.serviceReminders).toHaveBeenCalledTimes(1);
    expect(mocks.serviceReminders).toHaveBeenCalledWith({ tenantId: "legacy-tenant" });
    expect(mocks.clearSessions).not.toHaveBeenCalled();
  });

  it("the old 30-minute confirmation cron is gone and payments/digest keep their places", () => {
    startCron();
    expect(mocks.schedule.mock.calls.some((c) => c[0] === "*/30 * * * *")).toBe(false);
    expect(mocks.schedule.mock.calls[0]?.[0]).toBe("* * * * *");
    expect(mocks.schedule.mock.calls.at(-1)?.[0]).toBe("* * * * *");
  });

  it("skips overlapping ticks", async () => {
    let finish!: (r: { reminders: number; confirmations: number }) => void;
    mocks.serviceReminders.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const first = runServiceReminders();
    await runServiceReminders();
    await vi.waitFor(() => expect(mocks.serviceReminders).toHaveBeenCalledTimes(1));
    finish({ reminders: 0, confirmations: 0 });
    await first;
  });

  it("logs a rejection without throwing and runs again on the next tick", async () => {
    mocks.serviceReminders.mockRejectedValueOnce(new Error("db down")).mockResolvedValueOnce({ reminders: 0, confirmations: 0 });
    startCron();
    const tick = remindersTick();
    await expect(tick()).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalled();
    await tick();
    expect(mocks.serviceReminders).toHaveBeenCalledTimes(2);
  });

  it("runStartupJobs calls enqueueServiceReminders", async () => {
    mocks.reconcile.mockResolvedValue({ processed: 0, failed: 0 });
    mocks.connected.mockResolvedValue([{ tenantId: "legacy-tenant" }]);
    mocks.pending.mockResolvedValue([]);
    mocks.serviceReminders.mockResolvedValue({ reminders: 0, confirmations: 0 });
    mocks.prep.mockResolvedValue(0);
    mocks.gcal.mockResolvedValue({ processed: 0 });
    mocks.gcalTenants.mockResolvedValue([{ tenantId: "legacy-tenant" }]);
    mocks.digest.mockResolvedValue({ digested: 0, outboundId: null });
    mocks.aiTenants.mockResolvedValue([]);
    mocks.purge.mockResolvedValue(0);
    mocks.subs.mockResolvedValue({ processed: 0, failed: 0, skipped: 0 });
    await runStartupJobs();
    // HU-029b: el arranque concilia las suscripciones de Arzium.
    expect(mocks.subs).toHaveBeenCalledTimes(1);
    expect(mocks.subs.mock.invocationCallOrder[0]!).toBeGreaterThan(mocks.reconcile.mock.invocationCallOrder[0]!);
    expect(mocks.serviceReminders).toHaveBeenCalledTimes(1);
    expect(mocks.prep).toHaveBeenCalledTimes(1);
    // HU-028b: el arranque sincroniza Google Calendar por consultorio.
    expect(mocks.gcalTenants).toHaveBeenCalledTimes(1);
    expect(mocks.gcal).toHaveBeenCalledWith({ tenantId: "legacy-tenant" });
  });
});

describe("WhatsApp-intent sweeps", () => {
  const a = { tenantId: "a" };
  const b = { tenantId: "b" };
  const schedules = [
    { name: "reminders", index: 1, expression: "*/5 * * * *", run: mocks.serviceReminders, result: { reminders: 0, confirmations: 0 } },
    { name: "prep", index: 2, expression: "*/15 * * * *", run: mocks.prep, result: 0 },
    { name: "digest", index: 10, expression: "* * * * *", run: mocks.digest, result: { digested: 0, outboundId: null } },
  ];

  beforeEach(() => {
    vi.resetAllMocks();
    // Ensure the former implicit legacy route would invoke the domain, not fail in setup.
    outbox.resolveScope.mockResolvedValue({ scope: { tenantId: "legacy-tenant" } });
    const statuses = [
      { ...a, sessionKey: "key-a", connected: false },
      { ...a, sessionKey: "key-a", connected: false },
      { ...b, sessionKey: "key-b", connected: true },
      { tenantId: "legacy-tenant", sessionKey: null, connected: true },
      { tenantId: null, sessionKey: "unowned", connected: true },
    ];
    botStatus.findMany.mockImplementation(async (query) => {
      expect(query).toEqual({
        where: { tenantId: { not: null }, sessionKey: { not: null } },
        select: { tenantId: true },
      });
      return statuses.filter(row => row.tenantId !== null && row.sessionKey !== null)
        .map(({ tenantId }) => ({ tenantId }));
    });
    mocks.subs.mockResolvedValue({ processed: 0, failed: 0, skipped: 0 });
    for (const { run, result } of schedules) run.mockResolvedValue(result);
  });

  it.each(["suspended", "unavailable"])("reminder/confirmation generation skips only A when %s", async (state) => {
    license.access.mockImplementation(async (tenantId: string) => {
      if (tenantId === "b") return { mode: "full", reason: "not_enrolled" };
      if (state === "unavailable") throw new Error("lookup failed");
      return { mode: "read_only", reason: "suspended" };
    });
    await runServiceReminders();
    expect(license.access.mock.calls.map(([id]) => id)).toEqual(["a", "b"]);
    expect(mocks.serviceReminders.mock.calls).toEqual([[b]]);
  });

  it("does not queue preparation instructions while suspended", async () => {
    license.access.mockImplementation(async (tenantId: string) =>
      tenantId === "b" ? { mode: "full", reason: "not_enrolled" } : { mode: "read_only", reason: "suspended" });
    startCron();
    await mocks.schedule.mock.calls[2]![1]();
    expect(mocks.prep.mock.calls).toEqual([[b]]);
  });

  it.each(schedules)("$name isolates failures, deduplicates discovery and retries on a later tick", async ({ index, expression, run }) => {
    startCron();
    const [cadence, tick] = mocks.schedule.mock.calls[index]!;
    expect(cadence).toBe(expression);
    run.mockRejectedValueOnce(new Error("tenant A failed"));
    await expect(tick()).resolves.toBeUndefined();
    expect(run.mock.calls).toEqual([[a], [b]]);
    expect(mocks.error.mock.calls).toEqual([[a, expect.any(String)]]);
    await tick();
    expect(run.mock.calls).toEqual([[a], [b], [a], [b]]);
    expect(botStatus.findMany).toHaveBeenCalledTimes(2);
    expect(outbox.resolveScope).not.toHaveBeenCalled();
  });

  it.each(schedules)("$name shares its overlap guard across schedule registrations", async ({ index, run, result }) => {
    startCron();
    const registrations = mocks.schedule.mock.calls.length;
    startCron();
    const firstTick = mocks.schedule.mock.calls[index]![1];
    const secondTick = mocks.schedule.mock.calls[registrations + index]![1];
    let release!: () => void;
    run.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve(result); }));
    const first = firstTick();
    const second = secondTick();
    try {
      await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
      await second;
      expect(botStatus.findMany).toHaveBeenCalledTimes(1);
    } finally {
      release?.();
      await Promise.all([first, second]);
    }
    expect(run.mock.calls).toEqual([[a], [b]]);
    await secondTick();
    expect(run.mock.calls).toEqual([[a], [b], [a], [b]]);
  });

  it("sweeps all three jobs at startup in the established order even when prep fails for one tenant", async () => {
    mocks.connected.mockResolvedValue([a]);
    mocks.pending.mockResolvedValue([]);
    mocks.reconcile.mockResolvedValue({ processed: 0, failed: 0, skipped: 0 });
    mocks.gcalTenants.mockResolvedValue([a]);
    mocks.gcal.mockResolvedValue({ processed: 0 });
    const aiTenant = { tenantId: "legacy-tenant" }; // status exists, but session intent is disabled
    const cutoff = new Date("2026-07-04T12:00:00Z");
    mocks.aiCutoff.mockReturnValue(cutoff);
    mocks.aiTenants.mockResolvedValue([aiTenant]);
    mocks.purge.mockResolvedValue(0);
    mocks.prep.mockRejectedValueOnce(new Error("tenant A failed"));
    await runStartupJobs();
    for (const { run } of schedules) expect(run.mock.calls).toEqual([[a], [b]]);
    expect(mocks.aiTenants.mock.calls).toEqual([[cutoff]]);
    expect(mocks.purge.mock.calls).toEqual([[aiTenant, cutoff]]);
    expect(mocks.error.mock.calls).toEqual([[a, expect.any(String)]]);
    expect(outbox.resolveScope).not.toHaveBeenCalled();
    const order = [mocks.expire, mocks.serviceReminders, mocks.prep, mocks.gcal, mocks.digest, mocks.purge];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.mock.invocationCallOrder.at(-1)).toBeLessThan(order[i]!.mock.invocationCallOrder[0]!);
    }
  });
});

describe("sync de Google Calendar por consultorio (HU-028b)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.gcalTenants.mockResolvedValue([{ tenantId: "a" }, { tenantId: "b" }]);
  });
  /** El cron de Calendar es el segundo "* * * * *" (después de la conciliación, antes del resumen). */
  const calendarTick = () => {
    startCron();
    const everyMinute = mocks.schedule.mock.calls.filter((c) => c[0] === "* * * * *");
    expect(everyMinute).toHaveLength(3);
    return everyMinute[1]![1] as () => Promise<void>;
  };

  it("el cron de cada minuto recorre A y B; un throw en B no frena a A", async () => {
    mocks.gcalTenants.mockResolvedValue([{ tenantId: "b" }, { tenantId: "a" }]);
    mocks.gcal.mockImplementation(async (t: { tenantId: string }) => {
      if (t.tenantId === "b") throw Object.assign(new Error("boom"), { config: { headers: { Authorization: "Bearer SECRETO" } } });
      return { processed: 2 };
    });
    await expect(calendarTick()()).resolves.toBeUndefined();
    expect(mocks.gcal.mock.calls.map((c) => c[0])).toEqual([{ tenantId: "b" }, { tenantId: "a" }]);
    expect(mocks.error.mock.calls).toEqual([[{ tenantId: "b" }, "Error en sync de Google Calendar"]]);
    expect(mocks.info.mock.calls).toEqual([[{ tenantId: "a", processed: 2, error: undefined }, "Sync Google Calendar"]]);
    expect(JSON.stringify([...mocks.error.mock.calls, ...mocks.info.mock.calls])).not.toContain("SECRETO");
  });

  it("{ error } de B se loguea con tenantId y sin objeto err", async () => {
    mocks.gcal.mockImplementation(async (t: { tenantId: string }) =>
      t.tenantId === "b" ? { processed: 0, error: "Google Calendar respondió con error (status 401, invalid_grant)" } : { processed: 0 });
    await calendarTick()();
    expect(mocks.info.mock.calls).toEqual([[
      { tenantId: "b", processed: 0, error: "Google Calendar respondió con error (status 401, invalid_grant)" },
      "Sync Google Calendar",
    ]]);
    for (const [obj] of mocks.info.mock.calls) expect(obj).not.toHaveProperty("err");
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("si falla la lista de consultorios: log fijo y no propaga", async () => {
    mocks.gcalTenants.mockRejectedValue(new Error("db down SECRETO"));
    await expect(calendarTick()()).resolves.toBeUndefined();
    expect(mocks.gcal).not.toHaveBeenCalled();
    expect(mocks.error.mock.calls).toEqual([["Error en sync de Google Calendar"]]);
  });

  it("ticks solapados se saltean", async () => {
    let release!: () => void;
    mocks.gcal.mockImplementation(() => new Promise((r) => { release = () => r({ processed: 0 }); }));
    mocks.gcalTenants.mockResolvedValue([{ tenantId: "a" }]);
    const first = runGoogleCalendarSync();
    for (let i = 0; i < 10 && mocks.gcal.mock.calls.length === 0; i++) await Promise.resolve();
    expect(mocks.gcal).toHaveBeenCalledTimes(1);
    await runGoogleCalendarSync();
    expect(mocks.gcalTenants).toHaveBeenCalledTimes(1);
    release();
    await first;
    mocks.gcal.mockResolvedValue({ processed: 0 });
    await runGoogleCalendarSync();
    expect(mocks.gcalTenants).toHaveBeenCalledTimes(2);
  });
});

describe("renovación diaria de Mercado Pago (HU-023 / HU-028a)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    outbox.resolveScope.mockResolvedValue({ scope: { tenantId: "legacy-tenant" } });
    mocks.connected.mockResolvedValue([{ tenantId: "legacy-tenant" }]);
    mocks.pending.mockResolvedValue([]);
  });
  it("hay un cron \"0 6 * * *\" cuyo tick renueva una vez", async () => {
    mocks.mpRefresh.mockResolvedValue("refreshed");
    startCron();
    const daily = mocks.schedule.mock.calls.filter((c) => c[0] === "0 6 * * *");
    expect(daily).toHaveLength(1);
    await daily[0]![1]();
    expect(mocks.mpRefresh).toHaveBeenCalledTimes(1);
    expect(mocks.mpRefresh).toHaveBeenCalledWith({ tenantId: "legacy-tenant" });
    expect(mocks.info).toHaveBeenCalledWith({ tenantId: "legacy-tenant", result: "refreshed" }, "Renovación Mercado Pago");
    expect(outbox.resolveScope).not.toHaveBeenCalled();
    // Va entre Google Calendar y la limpieza de sesiones; los asserts de orden siguen valiendo.
    const exprs = mocks.schedule.mock.calls.map((c) => c[0]);
    expect(exprs[0]).toBe("* * * * *");
    expect(exprs.at(-2)).toBe("30 4 * * *");
    expect(exprs.indexOf("0 6 * * *")).toBeLessThan(exprs.lastIndexOf("*/5 * * * *"));
  });
  it("not_needed / not_connected no ensucian el log", async () => {
    mocks.mpRefresh.mockResolvedValue("not_needed");
    startCron();
    await mocks.schedule.mock.calls.find((c) => c[0] === "0 6 * * *")![1]();
    expect(mocks.info).not.toHaveBeenCalled();
  });
  it("si la renovación rechaza, no propaga y loguea sin el error crudo", async () => {
    mocks.mpRefresh.mockRejectedValue(new Error("Authorization: Bearer secreto"));
    startCron();
    const tick = mocks.schedule.mock.calls.find((c) => c[0] === "0 6 * * *")![1];
    await expect(tick()).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalledWith({ tenantId: "legacy-tenant" }, "Error renovando Mercado Pago");
    expect(JSON.stringify(mocks.error.mock.calls)).not.toContain("secreto");
  });
  it("HU-028a: renueva cada consultorio conectado; un throw en B no frena a A", async () => {
    mocks.connected.mockResolvedValue([{ tenantId: "b" }, { tenantId: "a" }]);
    mocks.mpRefresh.mockImplementation(async (t: { tenantId: string }) => {
      if (t.tenantId === "b") throw new Error("Authorization: Bearer secreto");
      return "refreshed";
    });
    startCron();
    await mocks.schedule.mock.calls.find((c) => c[0] === "0 6 * * *")![1]();
    expect(mocks.mpRefresh.mock.calls.map((c) => c[0])).toEqual([{ tenantId: "b" }, { tenantId: "a" }]);
    expect(mocks.error).toHaveBeenCalledWith({ tenantId: "b" }, "Error renovando Mercado Pago");
    expect(mocks.info).toHaveBeenCalledWith({ tenantId: "a", result: "refreshed" }, "Renovación Mercado Pago");
    expect(JSON.stringify([...mocks.error.mock.calls, ...mocks.info.mock.calls])).not.toContain("secreto");
  });
  it("HU-028a: si falla la lista de consultorios, no propaga", async () => {
    mocks.connected.mockRejectedValue(new Error("db down"));
    startCron();
    await expect(mocks.schedule.mock.calls.find((c) => c[0] === "0 6 * * *")![1]()).resolves.toBeUndefined();
    expect(mocks.mpRefresh).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith("Error renovando Mercado Pago");
  });
  it("la conciliación loguea los pagos salteados", async () => {
    mocks.reconcile.mockResolvedValue({ processed: 0, failed: 0, skipped: 2 });
    startCron();
    await mocks.schedule.mock.calls[0]![1]();
    expect(mocks.info).toHaveBeenCalledWith({ tenantId: "legacy-tenant", processed: 0, failed: 0, skipped: 2 }, "Conciliación Mercado Pago");
    expect(mocks.expire).toHaveBeenCalledTimes(1);
  });
});

// HU-029b (§B.8, §B.9.5): conciliación de suscripciones de Arzium (respaldo del webhook) cada 10 minutos.
describe("conciliación de suscripciones (HU-029b)", () => {
  beforeEach(() => vi.resetAllMocks());
  const tick = () => {
    startCron();
    return mocks.schedule.mock.calls.find((c) => c[0] === "*/10 * * * *")![1] as () => Promise<void>;
  };

  it("se registra justo después de la renovación diaria de Mercado Pago, sin romper el orden", () => {
    startCron();
    const crons = mocks.schedule.mock.calls.map((c) => c[0]);
    expect(crons.filter((c) => c === "*/10 * * * *")).toHaveLength(1);
    expect(crons.indexOf("*/10 * * * *")).toBe(crons.indexOf("0 6 * * *") + 1);
  });

  it("su tick llama reconcileOpenSubscriptions una vez y loguea solo si hubo trabajo", async () => {
    mocks.subs.mockResolvedValue({ processed: 0, failed: 0, skipped: 3 });
    await tick()();
    expect(mocks.subs).toHaveBeenCalledTimes(1);
    expect(mocks.info).not.toHaveBeenCalled();
    mocks.subs.mockResolvedValue({ processed: 2, failed: 1, skipped: 0 });
    await runSubscriptionReconciliation();
    expect(mocks.info).toHaveBeenCalledWith({ processed: 2, failed: 1, skipped: 0 }, "Conciliación de suscripciones");
  });

  it("no se solapa: dos ticks concurrentes → una sola llamada", async () => {
    let release!: () => void;
    mocks.subs.mockImplementation(() => new Promise((r) => { release = () => r({ processed: 0, failed: 0, skipped: 0 }); }));
    const run = tick();
    const first = run();
    const second = run();
    await second;
    expect(mocks.subs).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it("un error por suscripción se loguea con el id interno; un throw → logger.error sin el error", async () => {
    mocks.subs.mockImplementation(async (onError: (id: string) => void) => {
      onError("sub-1");
      return { processed: 0, failed: 1, skipped: 0 };
    });
    await runSubscriptionReconciliation();
    expect(mocks.warn).toHaveBeenCalledWith({ subscriptionId: "sub-1" }, "Error conciliando suscripción");
    mocks.subs.mockRejectedValue(new Error("Bearer TEST-secreto"));
    await expect(runSubscriptionReconciliation()).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalledWith("Error en conciliación de suscripciones");
    expect(JSON.stringify(mocks.error.mock.calls)).not.toContain("secreto");
  });
});

// HU-029c (§C.4.3, §C.6.4): chequeo diario de devoluciones de los cobros de la suscripción.
describe("revisión de devoluciones de suscripciones (HU-029c)", () => {
  beforeEach(() => vi.resetAllMocks());
  const tick = () => {
    startCron();
    return mocks.schedule.mock.calls.find((c) => c[0] === "20 5 * * *")![1] as () => Promise<void>;
  };

  it("se registra justo después de la conciliación de 10 minutos, una sola vez, sin romper los invariantes", () => {
    startCron();
    const crons = mocks.schedule.mock.calls.map((c) => c[0]);
    expect(crons.filter((c) => c === "20 5 * * *")).toHaveLength(1);
    expect(crons.indexOf("20 5 * * *")).toBe(crons.indexOf("*/10 * * * *") + 1);
    expect(crons.indexOf("*/10 * * * *")).toBe(crons.indexOf("0 6 * * *") + 1);
  });

  it("su tick llama reconcileSubscriptionRefunds y loguea solo si hubo trabajo", async () => {
    mocks.refunds.mockResolvedValue({ processed: 0, failed: 0, skipped: 0 });
    await tick()();
    expect(mocks.refunds).toHaveBeenCalledTimes(1);
    expect(mocks.info).not.toHaveBeenCalled();
    mocks.refunds.mockResolvedValue({ processed: 4, failed: 1, skipped: 0 });
    await runSubscriptionRefundCheck();
    expect(mocks.info).toHaveBeenCalledWith({ processed: 4, failed: 1, skipped: 0 }, "Revisión de devoluciones de suscripciones");
  });

  it("no se solapa: dos ticks concurrentes → una sola llamada", async () => {
    let release!: () => void;
    mocks.refunds.mockImplementation(() => new Promise((r) => { release = () => r({ processed: 0, failed: 0, skipped: 0 }); }));
    const run = tick();
    const first = run();
    await run();
    expect(mocks.refunds).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it("un error por cobro se loguea con el id interno; un throw → logger.error sin el error", async () => {
    mocks.refunds.mockImplementation(async (onError: (id: string) => void) => {
      onError("chg-1");
      return { processed: 0, failed: 1, skipped: 0 };
    });
    await runSubscriptionRefundCheck();
    expect(mocks.warn).toHaveBeenCalledWith({ chargeId: "chg-1" }, "Error revisando devoluciones de un cobro");
    mocks.refunds.mockRejectedValue(new Error("Bearer TEST-secreto"));
    await expect(runSubscriptionRefundCheck()).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalledWith("Error en revisión de devoluciones de suscripciones");
    expect(JSON.stringify(mocks.error.mock.calls)).not.toContain("secreto");
  });

  it("no corre en el arranque (runStartupJobs)", async () => {
    mocks.subs.mockResolvedValue({ processed: 0, failed: 0, skipped: 0 });
    await runStartupJobs().catch(() => undefined);
    expect(mocks.refunds).not.toHaveBeenCalled();
  });
});
