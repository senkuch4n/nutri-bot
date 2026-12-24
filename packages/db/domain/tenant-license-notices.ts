import { createHash } from "node:crypto";
import { describeTenantLicenseNotice, pickTenantLicenseNotices, type TenantLicenseNotice } from "@nutri-bot/core";
import { prisma } from "../index";
import { readTenantLicenseFacts, tenantLicenseMode } from "./subscriptions";

export type TenantLicenseNoticeEmail = { to: string; subject: string; text: string; idempotencyKey: string };
export type TenantLicenseNoticeEmailResult = { status: "accepted" | "retryable" | "permanently_rejected" | "misconfigured" };
export type SendTenantLicenseNoticeEmail = (email: TenantLicenseNoticeEmail) => Promise<TenantLicenseNoticeEmailResult>;
type OwnerKey = { tenantId: string; userId: string };
export type TenantLicenseNoticeEmailSettings = {
  regularizationLink?: string;
  /** Upper bound on OWNER memberships per page (default 100, maximum 500). */
  limit?: number;
  /** Default 60 seconds. Must outlast the provider request budget. Also the retry delay floor. */
  leaseMs?: number;
  /** Continue a sweep from the preceding page's nextCursor; restart without it on the next sweep. */
  after?: OwnerKey;
};
export type TenantLicenseNoticeEmailCounts = {
  scanned: number; accepted: number; retryable: number; stopped: number; nextCursor: OwnerKey | null;
  /** The provider refused our credentials or sender: the sweep stopped and its notices stay pending. */
  misconfigured?: true;
};

const PROVIDER_WINDOW_MS = 24 * 60 * 60 * 1000;
// Leave enough time for the Resend adapter's 10s request timeout before key expiry.
const PROVIDER_MARGIN_MS = 15_000;
const hashAddress = (address: string) => createHash("sha256").update(address).digest("hex");
const ownerEmail = ({ tenantId, userId }: OwnerKey) => prisma.tenantMembership.findFirst({
  where: { tenantId, userId, role: "OWNER" },
  select: { user: { select: { email: true } } },
});

export async function listCurrentOwnerLicenseNotices(tenantId: string, userId: string, at: Date): Promise<TenantLicenseNotice[]> {
  const owner = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId, role: "OWNER" }, select: { userId: true },
  });
  if (!owner) return [];
  const { subscription } = await readTenantLicenseFacts(tenantId);
  return subscription ? pickTenantLicenseNotices(subscription, at) : [];
}

/** Recompute only current notices, dedupe in Postgres, and never resend an unknown outcome. */
export async function runTenantLicenseNoticeEmails(
  at: Date, send: SendTenantLicenseNoticeEmail, settings: TenantLicenseNoticeEmailSettings = {},
): Promise<TenantLicenseNoticeEmailCounts> {
  const limit = Math.min(500, Math.max(1, Math.trunc(settings.limit || 100)));
  const leaseMs = Math.min(PROVIDER_WINDOW_MS, Math.max(1, Math.trunc(settings.leaseMs || 60_000)));
  const started = performance.now();
  const now = () => new Date(+at + Math.floor(performance.now() - started));
  const mode = tenantLicenseMode();
  const after = settings.after;
  const owners = await prisma.tenantMembership.findMany({
    where: {
      role: "OWNER",
      tenant: { subscriptions: { some: { mode } } },
      ...(after ? { OR: [{ tenantId: { gt: after.tenantId } }, { tenantId: after.tenantId, userId: { gt: after.userId } }] } : {}),
    },
    orderBy: [{ tenantId: "asc" }, { userId: "asc" }],
    take: limit,
    select: { tenantId: true, userId: true, user: { select: { email: true } } },
  });
  const last = owners.length === limit ? owners[owners.length - 1] : undefined;
  const counts: TenantLicenseNoticeEmailCounts = {
    scanned: owners.length, accepted: 0, retryable: 0, stopped: 0,
    nextCursor: last ? { tenantId: last.tenantId, userId: last.userId } : null,
  };
  const deliveries = prisma.tenantLicenseNoticeDelivery;
  for (const owner of owners) {
    const { tenantId, userId, user } = owner;
    const { subscription: facts } = await readTenantLicenseFacts(tenantId, mode);
    if (!facts || !user.email) continue;
    for (const notice of pickTenantLicenseNotices(facts, now())) {
      // Verified coverage can come from history; a replacement row must not reset dedupe.
      const identity = { tenantId, mode, ...notice, recipientId: userId };
      const { subject, message } = describeTenantLicenseNotice(notice);
      const text = settings.regularizationLink ? `${message}\n\n${settings.regularizationLink}` : message;
      await deliveries.createMany({
        data: { ...identity, subscriptionId: facts.id, subject, text, addressHash: hashAddress(user.email) },
        skipDuplicates: true,
      });
      const row = await deliveries.findUnique({ where: { tenantId_mode_kind_effectiveAt_recipientId: identity } });
      if (!row || row.state === "ACCEPTED" || row.state === "STOPPED") continue;
      const claimAt = now();
      if (row.leaseUntil && row.leaseUntil > claimAt) continue;
      const where = { id: row.id, state: row.state, attempt: row.attempt };
      const firstAttemptAt = row.firstAttemptAt ?? claimAt;
      const safeUntil = +firstAttemptAt + PROVIDER_WINDOW_MS - PROVIDER_MARGIN_MS;
      // An abandoned in-flight request might already have reached Resend. Only typed retryable results are retried.
      if (row.state === "SENDING" || +claimAt >= safeUntil) {
        counts.stopped += (await deliveries.updateMany({ where, data: { state: "STOPPED", leaseUntil: null } })).count;
        continue;
      }
      const attempt = row.attempt + 1;
      const leaseUntil = new Date(+claimAt + leaseMs);
      const claim = await deliveries.updateMany({ where, data: { state: "SENDING", attempt, firstAttemptAt, leaseUntil } });
      if (!claim.count) continue;
      const finish = async (state: "ACCEPTED" | "RETRYABLE" | "STOPPED") => (await deliveries.updateMany({
        where: { id: row.id, state: "SENDING", attempt },
        data: { state, leaseUntil: state === "RETRYABLE" ? leaseUntil : null },
      })).count;

      // Never dispatch from the scan snapshot. A payment, replacement, threshold, owner or email can change.
      const [{ subscription: fresh }, recipient] = await Promise.all([readTenantLicenseFacts(tenantId, mode), ownerEmail(owner)]);
      const checkedAt = now();
      const email = recipient?.user.email;
      if (checkedAt >= leaseUntil || +checkedAt >= safeUntil || !email || hashAddress(email) !== row.addressHash ||
          !fresh || !pickTenantLicenseNotices(fresh, checkedAt).some(
            (item) => item.kind === notice.kind && +item.effectiveAt === +notice.effectiveAt,
          )) {
        counts.stopped += await finish("STOPPED");
        continue;
      }
      let status: TenantLicenseNoticeEmailResult["status"] = "permanently_rejected";
      try {
        const result = await send({ to: email, subject: row.subject, text: row.text, idempotencyKey: `tenant-license-${row.id}` });
        status = result.status;
      } catch {
        // Do not log provider exceptions or retry an unclassified outcome.
      }
      if (status === "misconfigured") {
        // The provider did not process the request, so its key window starts again with the next attempt.
        await deliveries.updateMany({
          where: { id: row.id, state: "SENDING", attempt }, data: { state: "READY", firstAttemptAt: null, leaseUntil: null },
        });
        return { ...counts, nextCursor: after ?? null, misconfigured: true };
      }
      if (status === "accepted") counts.accepted += await finish("ACCEPTED");
      else if (status === "retryable" && Math.max(+now(), +leaseUntil) < safeUntil) counts.retryable += await finish("RETRYABLE");
      else counts.stopped += await finish("STOPPED");
    }
  }
  return counts;
}
