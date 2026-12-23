import type { SubscriptionStatusValue } from "./subscription-billing";

const HOUR_MS = 60 * 60 * 1000;
const REJECTION_GRACE_MS = 48 * HOUR_MS;
/** Mercado Pago charges when coverage ends and we verify the charge later: do not suspend in between. */
const CONFIRMATION_MARGIN_MS = 24 * HOUR_MS;

export type TenantLicenseFacts = {
  /** Some checkout of the clinic was ever authorized. An open or abandoned checkout alone does not enroll it. */
  enrolled: boolean;
  /** Subscription that was in force when the verified coverage ended. */
  status: SubscriptionStatusValue;
  authorizedAt: Date | null;
  canceledAt: Date | null;
  trialEndsAt: Date | null;
  paidUntil: Date | null;
  /** First verified rejection that qualifies for grace (see rejectionStartsGrace). */
  renewalRejectedAt: Date | null;
  /** Last full refund or chargeback that took away coverage still running. */
  coverageRevokedAt: Date | null;
};

export type TenantLicense =
  | { mode: "full"; reason: "not_enrolled" }
  | { mode: "full"; reason: "trial" | "paid" | "confirming" | "grace"; endsAt: Date }
  | { mode: "read_only"; reason: "suspended" };

const time = (date: Date | null) => date?.getTime() ?? -Infinity;

/** Subscribing after coverage ended restores access only through a verified charge. */
function wasInForceAt(authorizedAt: Date | null, coverageEnd: number): boolean {
  return authorizedAt !== null && authorizedAt.getTime() <= coverageEnd;
}

/** A rejected charge gives 48 hours only when it followed a trial or a paid period. */
export function rejectionStartsGrace(input: {
  authorizedAt: Date | null; coverageEnd: Date | null; debitAt: Date; rejectedAt: Date;
}): boolean {
  const coverageEnd = time(input.coverageEnd);
  // A retry can move the debit date, and a verification can arrive late: the earlier one places the charge.
  return wasInForceAt(input.authorizedAt, coverageEnd) &&
    Math.min(+input.debitAt, +input.rejectedAt) <= coverageEnd + CONFIRMATION_MARGIN_MS;
}

function resolveAccessEnd(facts: TenantLicenseFacts, at: Date): { reason: "confirming" | "grace"; endsAt: number } {
  const coverageEnd = Math.max(time(facts.paidUntil), time(facts.trialEndsAt));
  const rejected = facts.renewalRejectedAt !== null && facts.renewalRejectedAt <= at;
  let extendedEnd = -Infinity;
  if (rejected) {
    extendedEnd = time(facts.renewalRejectedAt) + REJECTION_GRACE_MS;
  } else if (wasInForceAt(facts.authorizedAt, coverageEnd) && time(facts.coverageRevokedAt) < coverageEnd) {
    extendedEnd = coverageEnd + CONFIRMATION_MARGIN_MS;
  }
  if (facts.status === "CANCELED") extendedEnd = Math.min(extendedEnd, time(facts.canceledAt));
  return { reason: rejected ? "grace" : "confirming", endsAt: Math.max(coverageEnd, extendedEnd) };
}

export function resolveTenantLicense(facts: TenantLicenseFacts | null, at: Date): TenantLicense {
  if (!facts?.enrolled) return { mode: "full", reason: "not_enrolled" };

  if (facts.paidUntil && at < facts.paidUntil) {
    return { mode: "full", reason: "paid", endsAt: facts.paidUntil };
  }
  if (facts.trialEndsAt && at < facts.trialEndsAt) {
    return { mode: "full", reason: "trial", endsAt: facts.trialEndsAt };
  }
  const { reason, endsAt } = resolveAccessEnd(facts, at);
  if (at.getTime() < endsAt) return { mode: "full", reason, endsAt: new Date(endsAt) };
  return { mode: "read_only", reason: "suspended" };
}

/** Start of the current suspension, or null while the clinic can operate. It identifies the suspension
 *  notice, so canceling an already suspended subscription must not move it. */
export function tenantSuspendedAt(facts: TenantLicenseFacts, at: Date): Date | null {
  if (resolveTenantLicense(facts, at).mode === "full") return null;
  const suspendedAt = Math.max(resolveAccessEnd(facts, at).endsAt, time(facts.coverageRevokedAt));
  // Authorized but never covered: it could not operate since the authorization.
  return suspendedAt === -Infinity ? facts.authorizedAt : new Date(suspendedAt);
}
