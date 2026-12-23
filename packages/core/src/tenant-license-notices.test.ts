import { describe, expect, it } from "vitest";
import type { TenantLicenseFacts } from "./tenant-license";
import { describeTenantLicenseNotice, pickTenantLicenseNotices } from "./tenant-license-notices";

const end = new Date("2026-12-05T09:00:00-03:00");
const hour = 3_600_000;
const before = (hours: number) => new Date(end.getTime() - hours * hour);
const after = (hours: number) => before(-hours);
const pending: TenantLicenseFacts = {
  enrolled: true, status: "PENDING", authorizedAt: before(24 * 30), canceledAt: null, trialEndsAt: null,
  paidUntil: null, renewalRejectedAt: null, coverageRevokedAt: null,
};
const paid: TenantLicenseFacts = { ...pending, status: "ACTIVE", paidUntil: end };
const trial: TenantLicenseFacts = { ...pending, status: "TRIALING", trialEndsAt: end };
const canceled: TenantLicenseFacts = { ...paid, status: "CANCELED", canceledAt: before(24 * 10) };

describe("pickTenantLicenseNotices", () => {
  it.each([["trial", trial], ["canceled", canceled]] as const)("selects only the newest due UTC threshold for a %s clinic", (_name, facts) => {
    for (const [hours, kind] of [[72, "EXPIRES_72H"], [48, "EXPIRES_48H"], [24, "EXPIRES_24H"]] as const) {
      const effectiveAt = before(hours);
      const expected = [{ kind, effectiveAt }];
      expect(pickTenantLicenseNotices(facts, effectiveAt)).toEqual(expected);
      expect(pickTenantLicenseNotices(facts, new Date(effectiveAt.getTime() + 1))).toEqual(expected);
      const prior = hours === 72 ? [] : [{ kind: hours === 48 ? "EXPIRES_72H" : "EXPIRES_48H", effectiveAt: before(hours + 24) }];
      expect(pickTenantLicenseNotices(facts, new Date(effectiveAt.getTime() - 1))).toEqual(prior);
    }
  });

  it("does not warn a clinic that renews automatically, nor once a payment follows its trial", () => {
    for (const hours of [72, 48, 24, 1]) {
      expect(pickTenantLicenseNotices(paid, before(hours))).toEqual([]);
      expect(pickTenantLicenseNotices({ ...paid, trialEndsAt: before(24 * 30) }, before(hours))).toEqual([]);
      expect(pickTenantLicenseNotices({ ...paid, trialEndsAt: before(hours - 1) }, before(hours))).toEqual([]);
    }
  });

  it("does not announce a suspension while a renewal is being confirmed", () => {
    for (const facts of [paid, trial]) {
      expect(pickTenantLicenseNotices(facts, end)).toEqual([]);
      expect(pickTenantLicenseNotices(facts, new Date(+after(24) - 1))).toEqual([]);
      for (const at of [after(24), after(25)]) {
        expect(pickTenantLicenseNotices(facts, at)).toEqual([{ kind: "SUSPENDED", effectiveAt: after(24) }]);
      }
    }
    for (const facts of [canceled, { ...trial, status: "CANCELED", canceledAt: before(24), renewalRejectedAt: before(24) }] satisfies TenantLicenseFacts[]) {
      expect(pickTenantLicenseNotices(facts, end)).toEqual([{ kind: "SUSPENDED", effectiveAt: end }]);
    }
  });

  it("announces every suspension, also when a full refund leaves no coverage", () => {
    const refunded = { ...paid, paidUntil: null, coverageRevokedAt: before(5) };
    expect(pickTenantLicenseNotices(refunded, before(5))).toEqual([{ kind: "SUSPENDED", effectiveAt: before(5) }]);
    // A refund after the trial gets its own instant: the earlier expiry could already have been announced.
    expect(pickTenantLicenseNotices({ ...refunded, trialEndsAt: before(48) }, end)).toEqual([{ kind: "SUSPENDED", effectiveAt: before(5) }]);
    expect(pickTenantLicenseNotices(pending, end)).toEqual([{ kind: "SUSPENDED", effectiveAt: pending.authorizedAt }]);
    expect(pickTenantLicenseNotices({ ...pending, enrolled: false, authorizedAt: null }, end)).toEqual([]);
  });

  it("announces a verified rejection until it is cleared, and the suspension when its grace ends", () => {
    for (const base of [paid, trial]) {
      const rejected: TenantLicenseFacts = { ...base, status: "PAST_DUE", renewalRejectedAt: after(1) };
      const rejection = { kind: "RENEWAL_REJECTED", effectiveAt: after(1) };
      expect(pickTenantLicenseNotices(rejected, end)).toEqual([]);
      expect(pickTenantLicenseNotices(rejected, after(1))).toEqual([rejection]);
      expect(pickTenantLicenseNotices(rejected, new Date(+after(49) - 1))).toEqual([rejection]);
      expect(pickTenantLicenseNotices(rejected, after(49))).toEqual([rejection, { kind: "SUSPENDED", effectiveAt: after(49) }]);
      expect(pickTenantLicenseNotices({ ...rejected, renewalRejectedAt: null }, after(1))).toEqual([]);
    }
  });
});

it("provides Spanish copy for all five notices without interpolating dates or personal data", () => {
  for (const [kind, subject] of [
    ["EXPIRES_72H", "Tu licencia vence en las próximas 72 horas"],
    ["EXPIRES_48H", "Tu licencia vence en las próximas 48 horas"],
    ["EXPIRES_24H", "Tu licencia vence en las próximas 24 horas"],
    ["RENEWAL_REJECTED", "Se rechazó el pago de tu suscripción"],
    ["SUSPENDED", "Tu licencia está suspendida"],
  ] as const) {
    const copy = describeTenantLicenseNotice({ kind, effectiveAt: end });
    expect(copy.subject).toBe(subject);
    expect(copy.message).toContain("panel");
    expect(describeTenantLicenseNotice({ kind, effectiveAt: before(24) })).toEqual(copy);
  }
});
