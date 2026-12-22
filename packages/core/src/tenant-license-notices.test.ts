import { describe, expect, it } from "vitest";
import type { TenantLicenseFacts } from "./tenant-license";
import { describeTenantLicenseNotice, pickTenantLicenseNotices } from "./tenant-license-notices";

const end = new Date("2026-12-05T09:00:00-03:00");
const hour = 3_600_000;
const before = (hours: number) => new Date(end.getTime() - hours * hour);
const pending: TenantLicenseFacts = {
  enrolled: true, status: "PENDING", trialEndsAt: null, paidUntil: null, renewalRejectedAt: null,
};
const paid: TenantLicenseFacts = { ...pending, status: "ACTIVE", paidUntil: end };

describe("pickTenantLicenseNotices", () => {
  it("selects only the newest due UTC threshold, with a stable effective instant", () => {
    for (const [hours, kind] of [[72, "EXPIRES_72H"], [48, "EXPIRES_48H"], [24, "EXPIRES_24H"]] as const) {
      const effectiveAt = before(hours);
      const expected = [{ kind, effectiveAt }];
      expect(pickTenantLicenseNotices(paid, effectiveAt)).toEqual(expected);
      expect(pickTenantLicenseNotices(paid, new Date(effectiveAt.getTime() + 1))).toEqual(expected);
      const prior = hours === 72 ? [] : [{ kind: hours === 48 ? "EXPIRES_72H" : "EXPIRES_48H", effectiveAt: before(hours + 24) }];
      expect(pickTenantLicenseNotices(paid, new Date(effectiveAt.getTime() - 1))).toEqual(prior);
    }
  });

  it("suspends on persisted paid or trial expiry, but not with no evidence of a deadline", () => {
    expect(pickTenantLicenseNotices(pending, end)).toEqual([]);
    expect(pickTenantLicenseNotices({ ...paid, paidUntil: null }, end)).toEqual([]);
    for (const facts of [paid, { ...pending, status: "TRIALING", trialEndsAt: end }, { ...pending, status: "CANCELED", trialEndsAt: end }, { ...paid, status: "CANCELED", renewalRejectedAt: before(24) }] satisfies TenantLicenseFacts[]) {
      expect(pickTenantLicenseNotices(facts, before(24))).toEqual([{ kind: "EXPIRES_24H", effectiveAt: before(24) }]);
      expect(pickTenantLicenseNotices(facts, end)).toEqual([{ kind: "SUSPENDED", effectiveAt: end }]);
      expect(pickTenantLicenseNotices(facts, new Date(end.getTime() + hour))).toEqual([{ kind: "SUSPENDED", effectiveAt: end }]);
    }
  });

  it("shows verified rejection independently of paid coverage, and drops it when cleared", () => {
    const renewalRejectedAt = before(24);
    const rejected = { ...paid, renewalRejectedAt };
    expect(pickTenantLicenseNotices(rejected, before(25))).toEqual([{ kind: "EXPIRES_48H", effectiveAt: before(48) }]);
    expect(pickTenantLicenseNotices(rejected, renewalRejectedAt)).toEqual(expect.arrayContaining([
      { kind: "EXPIRES_24H", effectiveAt: before(24) }, { kind: "RENEWAL_REJECTED", effectiveAt: renewalRejectedAt },
    ]));
    expect(pickTenantLicenseNotices(rejected, renewalRejectedAt)).toHaveLength(2);
    expect(pickTenantLicenseNotices({ ...rejected, renewalRejectedAt: null }, renewalRejectedAt)).toEqual([
      { kind: "EXPIRES_24H", effectiveAt: before(24) },
    ]);
  });

  it("uses the latest applicable paid, trial or grace end for suspension", () => {
    for (const facts of [
      { ...paid, paidUntil: before(1), renewalRejectedAt: before(48) },
      { ...paid, trialEndsAt: before(1), renewalRejectedAt: before(49) },
      { ...paid, paidUntil: before(1), trialEndsAt: end, renewalRejectedAt: before(49) },
    ]) {
      const rejection = { kind: "RENEWAL_REJECTED", effectiveAt: facts.renewalRejectedAt };
      expect(pickTenantLicenseNotices(facts, new Date(end.getTime() - 1)).map(({ kind }) => kind)).not.toContain("SUSPENDED");
      const notices = pickTenantLicenseNotices(facts, end);
      expect(notices).toHaveLength(2);
      expect(notices).toEqual(expect.arrayContaining([rejection, { kind: "SUSPENDED", effectiveAt: end }]));
    }
  });
});

it("provides Spanish copy for all five notices without interpolating dates or personal data", () => {
  for (const [kind, subject] of [
    ["EXPIRES_72H", "Tu licencia vence en las próximas 72 horas"],
    ["EXPIRES_48H", "Tu licencia vence en las próximas 48 horas"],
    ["EXPIRES_24H", "Tu licencia vence en las próximas 24 horas"],
    ["RENEWAL_REJECTED", "Se rechazó el pago de tu renovación"],
    ["SUSPENDED", "Tu licencia está suspendida"],
  ] as const) {
    const copy = describeTenantLicenseNotice({ kind, effectiveAt: end });
    expect(copy.subject).toBe(subject);
    expect(copy.message).toContain("panel");
    expect(describeTenantLicenseNotice({ kind, effectiveAt: before(24) })).toEqual(copy);
  }
});
