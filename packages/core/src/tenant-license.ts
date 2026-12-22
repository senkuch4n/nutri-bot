import type { SubscriptionStatusValue } from "./subscription-billing";

const RENEWAL_GRACE_MS = 48 * 60 * 60 * 1000;

export type TenantLicenseFacts = {
  /** Some checkout of the clinic was ever authorized. An open or abandoned checkout alone does not enroll it. */
  enrolled: boolean;
  status: SubscriptionStatusValue;
  trialEndsAt: Date | null;
  paidUntil: Date | null;
  renewalRejectedAt: Date | null;
};

export type TenantLicense =
  | { mode: "full"; reason: "not_enrolled" }
  | { mode: "full"; reason: "trial" | "paid" | "grace"; endsAt: Date }
  | { mode: "read_only"; reason: "suspended" };

export function resolveTenantLicense(facts: TenantLicenseFacts | null, at: Date): TenantLicense {
  if (!facts?.enrolled) return { mode: "full", reason: "not_enrolled" };

  if (facts.paidUntil && at < facts.paidUntil) {
    return { mode: "full", reason: "paid", endsAt: facts.paidUntil };
  }
  if (facts.status !== "CANCELED" && facts.trialEndsAt && at < facts.trialEndsAt) {
    return { mode: "full", reason: "trial", endsAt: facts.trialEndsAt };
  }
  if (facts.status !== "CANCELED" && facts.renewalRejectedAt && at >= facts.renewalRejectedAt) {
    const endsAt = new Date(facts.renewalRejectedAt.getTime() + RENEWAL_GRACE_MS);
    if (at < endsAt) return { mode: "full", reason: "grace", endsAt };
  }
  return { mode: "read_only", reason: "suspended" };
}
