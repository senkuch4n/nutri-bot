import { beforeEach, describe, expect, it, vi } from "vitest";
import { listCurrentOwnerLicenseNotices, runTenantLicenseNoticeEmails, type TenantLicenseNoticeEmail } from "./tenant-license-notices";
import { getTenantAccess } from "./subscriptions";

const db = vi.hoisted(() => ({
  tenantMembership: { findFirst: vi.fn(), findMany: vi.fn() },
  tenantSubscription: { findMany: vi.fn() },
  subscriptionCharge: { findMany: vi.fn() },
  tenant: { findUnique: vi.fn() },
  subscriptionBillingSwitch: { findUnique: vi.fn() },
  tenantLicenseNoticeDelivery: { createMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
}));
vi.mock("../index", () => ({ prisma: db }));

const at = new Date("2026-12-05T23:00:00-03:00");
const hour = 3_600_000;
const end = new Date(+at + 24 * hour);
const owner = { tenantId: "tenant-a", userId: "owner-a", user: { email: "owner@example.test" } };
const current = { id: "replacement", status: "PENDING", authorizedAt: null, canceledAt: null, trialEndsAt: null, paidUntil: null, renewalRejectedAt: null };
const history = { ...current, id: "old", status: "CANCELED", authorizedAt: new Date(+at - 48 * hour), canceledAt: new Date(+at - hour), paidUntil: end };
const abandoned = { ...current, status: "CANCELED" };

type Attempt = { id: string; state: string; attempt: number; firstAttemptAt: Date | null; leaseUntil: Date | null };
const deliveries = new Map<string, Attempt & Record<string, unknown>>();
const uniqueKey = (row: Record<string, unknown>) => JSON.stringify([
  row.tenantId, row.mode, row.kind, row.effectiveAt, row.recipientId,
]);

beforeEach(() => {
  vi.resetAllMocks();
  deliveries.clear();
  db.tenantMembership.findFirst.mockResolvedValue(owner);
  db.tenantMembership.findMany.mockResolvedValue([owner]);
  db.tenantSubscription.findMany.mockResolvedValue([current, history]);
  db.subscriptionCharge.findMany.mockResolvedValue([]);
  db.tenant.findUnique.mockResolvedValue({ billingExemptAt: null, trial: null });
  db.subscriptionBillingSwitch.findUnique.mockResolvedValue({ enabledAt: new Date(0) });
  db.tenantLicenseNoticeDelivery.createMany.mockImplementation(async ({ data }) => {
    const key = uniqueKey(data);
    if (deliveries.has(key)) return { count: 0 };
    deliveries.set(key, { ...data, id: deliveries.size ? `delivery-${deliveries.size}` : "delivery", state: "READY", attempt: 0, firstAttemptAt: null, leaseUntil: null });
    return { count: 1 };
  });
  db.tenantLicenseNoticeDelivery.findUnique.mockImplementation(async ({ where }) => {
    const identity = Object.values(where)[0] as Record<string, unknown>;
    const delivery = deliveries.get(uniqueKey(identity));
    return delivery && { ...delivery };
  });
  db.tenantLicenseNoticeDelivery.updateMany.mockImplementation(async ({ where, data }) => {
    for (const [key, delivery] of deliveries) {
      if (delivery.id !== where.id || delivery.state !== where.state || delivery.attempt !== where.attempt) continue;
      deliveries.set(key, { ...delivery, ...data });
      return { count: 1 };
    }
    return { count: 0 };
  });
});

const accepted = () => vi.fn(async (_email: TenantLicenseNoticeEmail) => ({ status: "accepted" as const }));

describe("license notices", () => {
  it("uses the current-mode replacement and verified historical coverage at the exact threshold, only for the current OWNER", async () => {
    db.tenantMembership.findFirst.mockResolvedValueOnce(null);
    expect(await listCurrentOwnerLicenseNotices("tenant-a", "staff", at)).toEqual([]);
    expect(db.tenantSubscription.findMany).not.toHaveBeenCalled();
    expect(await listCurrentOwnerLicenseNotices("tenant-a", "owner-a", at)).toEqual([{ kind: "EXPIRES_24H", effectiveAt: at }]);
    expect(db.tenantMembership.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({ where: { tenantId: "tenant-a", userId: "owner-a", role: "OWNER" } }));
    expect(db.tenantSubscription.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { tenantId: "tenant-a", mode: "SANDBOX" } }));
  });

  it("allows only one overlapping claim and dedupes across later runs", async () => {
    const send = accepted();
    const runs = await Promise.all([runTenantLicenseNoticeEmails(at, send), runTenantLicenseNoticeEmails(at, send)]);
    expect(runs.map(r => r.accepted).sort()).toEqual([0, 1]);
    expect((await runTenantLicenseNoticeEmails(at, send)).accepted).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({
      to: owner.user.email, idempotencyKey: "tenant-license-delivery",
      subject: "Tu licencia vence en las próximas 24 horas",
      text: "Revisá el estado de tu suscripción en el panel para evitar interrupciones.",
    });
  });

  it("dedupes the same verified deadline after a replacement checkout is abandoned", async () => {
    const send = accepted();
    db.tenantSubscription.findMany.mockResolvedValue([history]);
    expect((await runTenantLicenseNoticeEmails(at, send)).accepted).toBe(1);
    db.tenantSubscription.findMany.mockResolvedValue([abandoned, history]);
    expect(await runTenantLicenseNoticeEmails(at, send)).toEqual({ scanned: 1, accepted: 0, retryable: 0, stopped: 0, nextCursor: null });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("still sends if the replacement is abandoned between the scan and recheck", async () => {
    db.tenantSubscription.findMany.mockResolvedValueOnce([history]).mockResolvedValueOnce([abandoned, history]);
    const send = accepted();
    expect(await runTenantLicenseNoticeEmails(at, send)).toEqual({ scanned: 1, accepted: 1, retryable: 0, stopped: 0, nextCursor: null });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("keeps otherwise identical notices separate in SANDBOX and LIVE", async () => {
    const send = accepted();
    db.tenantSubscription.findMany.mockImplementation(async ({ where }) => [
      { ...history, id: where.mode === "LIVE" ? "live" : "sandbox" },
    ]);
    try {
      vi.stubEnv("NODE_ENV", "test");
      expect((await runTenantLicenseNoticeEmails(at, send)).accepted).toBe(1);
      vi.stubEnv("NODE_ENV", "production");
      expect((await runTenantLicenseNoticeEmails(at, send)).accepted).toBe(1);
      expect((await runTenantLicenseNoticeEmails(at, send)).accepted).toBe(0);
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[0]?.[0].idempotencyKey).not.toBe(send.mock.calls[1]?.[0].idempotencyKey);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("keeps the same payload on a typed retry even when settings change", async () => {
    const send = vi.fn(async () => ({ status: "retryable" as const }));
    expect((await runTenantLicenseNoticeEmails(at, send, { regularizationLink: "https://example.test/old", leaseMs: 1_000 })).retryable).toBe(1);
    const next = accepted();
    expect((await runTenantLicenseNoticeEmails(new Date(+at + 2_000), next, { regularizationLink: "https://example.test/new" })).accepted).toBe(1);
    expect(next.mock.calls).toEqual(send.mock.calls);
  });

  it("keeps notices pending and stops the sweep when the provider refuses our configuration", async () => {
    const second = { ...owner, userId: "owner-b" };
    db.tenantMembership.findMany.mockResolvedValue([owner, second]);
    const after = { tenantId: "tenant-0", userId: "owner-0" };
    const send = vi.fn(async () => ({ status: "misconfigured" as const }));
    expect(await runTenantLicenseNoticeEmails(at, send, { after })).toEqual({
      scanned: 2, accepted: 0, retryable: 0, stopped: 0, nextCursor: after, misconfigured: true,
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect([...deliveries.values()]).toMatchObject([{ state: "READY", firstAttemptAt: null, leaseUntil: null }]);
    // Fixed later, still within the same notice: both owners get it.
    const fixed = accepted();
    expect((await runTenantLicenseNoticeEmails(new Date(+at + hour), fixed)).accepted).toBe(2);
    expect(fixed).toHaveBeenCalledTimes(2);
  });

  it("notifies once a suspension caused by a full refund of the only payment", async () => {
    const refundedAt = new Date(+at - hour);
    db.tenantSubscription.findMany.mockResolvedValue([{ ...history, status: "ACTIVE", canceledAt: null, paidUntil: null }]);
    db.subscriptionCharge.findMany.mockResolvedValue([{ refundedAt, periodEnd: end }]);
    expect(await listCurrentOwnerLicenseNotices("tenant-a", "owner-a", at)).toEqual([{ kind: "SUSPENDED", effectiveAt: refundedAt }]);
    const send = accepted();
    await runTenantLicenseNoticeEmails(at, send);
    await runTenantLicenseNoticeEmails(new Date(+at + 25 * hour), send);
    expect(send.mock.calls).toEqual([[expect.objectContaining({ subject: "Tu licencia está suspendida" })]]);
  });

  it("rechecks membership and verified facts after claiming, before sending", async () => {
    const send = accepted();
    db.tenantMembership.findFirst.mockResolvedValueOnce(null);
    expect(await runTenantLicenseNoticeEmails(at, send)).toEqual({ scanned: 1, accepted: 0, retryable: 0, stopped: 1, nextCursor: null });
    expect(send).not.toHaveBeenCalled();
    deliveries.clear();
    db.tenantSubscription.findMany.mockResolvedValueOnce([current, history]).mockResolvedValueOnce([{ ...current, paidUntil: new Date(+at + 90 * hour) }]);
    expect((await runTenantLicenseNoticeEmails(at, send)).stopped).toBe(1);
    expect(send).not.toHaveBeenCalled();
  });

  it("does not retry after the provider key window or when the owner's email changed", async () => {
    db.tenantSubscription.findMany.mockResolvedValue([current, { ...history, paidUntil: at }]);
    const send = vi.fn(async () => ({ status: "retryable" as const }));
    expect((await runTenantLicenseNoticeEmails(at, send)).retryable).toBe(1);
    const next = accepted();
    expect((await runTenantLicenseNoticeEmails(new Date(+at + 24 * hour), next)).stopped).toBe(1);
    expect(next).not.toHaveBeenCalled();
    deliveries.clear();
    expect((await runTenantLicenseNoticeEmails(at, send)).retryable).toBe(1);
    db.tenantMembership.findFirst.mockResolvedValue({ ...owner, user: { email: "changed@example.test" } });
    expect((await runTenantLicenseNoticeEmails(new Date(+at + hour), next)).stopped).toBe(1);
    expect(next).not.toHaveBeenCalled();
  });

  it("preserves paid access through replacement checkout and suspends exactly at verified coverage end", async () => {
    expect(await getTenantAccess("tenant-a", at)).toEqual({ mode: "full", reason: "paid", endsAt: end });
    expect(await getTenantAccess("tenant-a", end)).toEqual({ mode: "read_only", reason: "suspended" });
  });

  it("does not retry an untyped exception or resurrect a superseded lease on a late response", async () => {
    const send = vi.fn(async () => { throw new Error("private provider error"); });
    await runTenantLicenseNoticeEmails(at, send);
    await runTenantLicenseNoticeEmails(new Date(+at + hour), send);
    expect(send).toHaveBeenCalledTimes(1);
    deliveries.clear();
    const restarted = accepted();
    let stopped: number | undefined;
    const late = vi.fn(async () => {
      stopped = (await runTenantLicenseNoticeEmails(new Date(+at + 2_000), restarted)).stopped;
      return { status: "accepted" as const };
    });
    expect((await runTenantLicenseNoticeEmails(at, late, { leaseMs: 1_000 })).accepted).toBe(0);
    expect(stopped).toBe(1);
    expect(late).toHaveBeenCalledTimes(1);
    expect(restarted).not.toHaveBeenCalled();
  });
});
