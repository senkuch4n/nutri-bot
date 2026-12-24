import { CHARGE_CONFIRMATION_MARGIN_MS, type SubscriptionStatusValue } from "./subscription-billing";

const REJECTION_GRACE_MS = 48 * 60 * 60 * 1000;
/** HU-036 (D3): time to subscribe since billing is switched on, for every clinic. */
export const BILLING_ENABLED_GRACE_MS = 72 * 60 * 60 * 1000;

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

/** HU-036: what Numa knows about the clinic besides its subscription. */
export type OwnAccessFacts = {
  /** Marked as exempt AND never had verified coverage of a subscription (P2). */
  exempt: boolean;
  /** When billing was last switched on. null = off: nobody is cut (P6). Always present, with a trial or not. */
  billingEnabledAt: Date | null;
  trial: null | { startedAt: Date; endsAt: Date };
  /** Authorization of the open subscription that awaits its first charge without having a trial. null = none. */
  firstChargePendingSince: Date | null;
  /** First verified rejection of the first charge of the open subscription, if it gave no 48 hours (P5, P10). null = none. */
  firstChargeRejectedAt: Date | null;
};

/** Billing switched on long ago and nothing else: the rules of HU-030. */
export const NO_OWN_ACCESS: OwnAccessFacts = {
  exempt: false, billingEnabledAt: new Date(0), trial: null, firstChargePendingSince: null, firstChargeRejectedAt: null,
};

export type TenantLicense =
  | { mode: "full"; reason: "not_enrolled" | "exempt" | "billing_off" }
  | { mode: "full"; reason: "trial" | "paid" | "confirming" | "grace" | "numa_trial" | "billing_deadline"; endsAt: Date }
  | { mode: "read_only"; reason: "suspended" | "trial_ended" };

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
    Math.min(+input.debitAt, +input.rejectedAt) <= coverageEnd + CHARGE_CONFIRMATION_MARGIN_MS;
}

function resolveAccessEnd(facts: TenantLicenseFacts, at: Date): { reason: "confirming" | "grace"; endsAt: number } {
  const coverageEnd = Math.max(time(facts.paidUntil), time(facts.trialEndsAt));
  const rejected = facts.renewalRejectedAt !== null && facts.renewalRejectedAt <= at;
  let extendedEnd = -Infinity;
  if (rejected) {
    extendedEnd = time(facts.renewalRejectedAt) + REJECTION_GRACE_MS;
  } else if (wasInForceAt(facts.authorizedAt, coverageEnd) && time(facts.coverageRevokedAt) < coverageEnd) {
    // Mercado Pago charges when coverage ends and we verify the charge later: do not suspend in between.
    extendedEnd = coverageEnd + CHARGE_CONFIRMATION_MARGIN_MS;
  }
  if (facts.status === "CANCELED") extendedEnd = Math.min(extendedEnd, time(facts.canceledAt));
  return { reason: rejected ? "grace" : "confirming", endsAt: Math.max(coverageEnd, extendedEnd) };
}

/** Nobody is cut before it: the end of the trial of Numa or 72 hours since billing was switched on, the later one.
 *  null = billing off: no limit. */
export function numaAccessDeadline({ billingEnabledAt, trial }: OwnAccessFacts): Date | null {
  if (!billingEnabledAt) return null;
  return new Date(Math.max(time(trial?.endsAt ?? null), +billingEnabledAt + BILLING_ENABLED_GRACE_MS));
}

/** The first row that applies wins (SDD of HU-036, §4.2), except among the deadline, the margin and the grace: there
 *  the one that ends later does. Every end is exclusive. */
export function resolveTenantLicense(
  facts: TenantLicenseFacts | null, at: Date, own: OwnAccessFacts = NO_OWN_ACCESS,
): TenantLicense {
  if (facts?.paidUntil && at < facts.paidUntil) return { mode: "full", reason: "paid", endsAt: facts.paidUntil };
  if (own.exempt) return { mode: "full", reason: "exempt" };
  if (facts?.trialEndsAt && at < facts.trialEndsAt) return { mode: "full", reason: "trial", endsAt: facts.trialEndsAt };
  if (own.trial && at < own.trial.endsAt) return { mode: "full", reason: "numa_trial", endsAt: own.trial.endsAt };

  const deadline = numaAccessDeadline(own);
  if (!deadline) return { mode: "full", reason: "billing_off" };
  const extension = facts?.enrolled ? resolveAccessEnd(facts, at) : null;
  if (extension && extension.endsAt > Math.max(+at, +deadline)) {
    return { mode: "full", reason: extension.reason, endsAt: new Date(extension.endsAt) };
  }
  if (at < deadline) return { mode: "full", reason: "billing_deadline", endsAt: deadline };

  if (!facts?.enrolled) return own.trial ? { mode: "read_only", reason: "trial_ended" } : { mode: "full", reason: "not_enrolled" };
  // Another subscription, authorized later, can have its first charge pending or rejected while `facts` still name the canceled one.
  const leftWithoutPaying = facts.status === "CANCELED" && !facts.paidUntil && !facts.coverageRevokedAt &&
    !own.firstChargePendingSince && !own.firstChargeRejectedAt;
  return { mode: "read_only", reason: own.trial && leftWithoutPaying ? "trial_ended" : "suspended" };
}

/** Until when the clinic can operate if no other charge comes in. null = no limit. */
export function tenantAccessEndsAt(
  facts: TenantLicenseFacts | null, at: Date, own: OwnAccessFacts = NO_OWN_ACCESS,
): Date | null {
  const deadline = numaAccessDeadline(own);
  if (own.exempt || !deadline || !(own.trial || facts?.enrolled)) return null;
  return new Date(Math.max(+deadline, facts ? resolveAccessEnd(facts, at).endsAt : -Infinity));
}

/** Start of the current suspension, or null while the clinic can operate. It identifies the suspension
 *  notice, so authorizing, canceling or subscribing again must not move it. */
export function tenantSuspendedAt(
  facts: TenantLicenseFacts | null, at: Date, own: OwnAccessFacts = NO_OWN_ACCESS,
): Date | null {
  if (resolveTenantLicense(facts, at, own).mode === "full") return null;
  const accessEnd = time(tenantAccessEndsAt(facts, at, own));
  if (!own.trial && facts && !facts.coverageRevokedAt && resolveAccessEnd(facts, at).endsAt === -Infinity) {
    // Never on trial nor covered: it could operate until it authorized a subscription.
    return facts.authorizedAt && new Date(Math.max(accessEnd, +facts.authorizedAt));
  }
  return new Date(Math.max(accessEnd, time(facts?.coverageRevokedAt ?? null)));
}

/** Its first charge can still arrive (P8): the suspension is not announced yet. */
export function isAwaitingFirstCharge({ firstChargePendingSince }: OwnAccessFacts, at: Date): boolean {
  return firstChargePendingSince !== null && +at < +firstChargePendingSince + CHARGE_CONFIRMATION_MARGIN_MS;
}
