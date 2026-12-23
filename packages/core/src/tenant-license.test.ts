import { describe, expect, it } from "vitest";
import { resolveTenantLicense, tenantSuspendedAt, type TenantLicenseFacts } from "./tenant-license";

const HOUR = 3_600_000;
const end = new Date("2026-12-05T12:00:00Z");
const sameEnd = new Date("2026-12-05T09:00:00-03:00");
const after = (hours: number, ms = 0) => new Date(end.getTime() + hours * HOUR + ms);
const authorizedAt = after(-30 * 24);
const facts: TenantLicenseFacts = {
  enrolled: true,
  status: "PENDING",
  authorizedAt,
  canceledAt: null,
  trialEndsAt: null,
  paidUntil: null,
  renewalRejectedAt: null,
  coverageRevokedAt: null,
};
const paid: TenantLicenseFacts = { ...facts, status: "ACTIVE", paidUntil: sameEnd };
const trial: TenantLicenseFacts = { ...facts, status: "TRIALING", trialEndsAt: sameEnd };

const readOnly = { mode: "read_only", reason: "suspended" };

describe("resolveTenantLicense", () => {
  it("keeps a clinic operating until a checkout is authorized, even if it was abandoned", () => {
    const notEnrolled = { mode: "full", reason: "not_enrolled" };
    const checkout = { ...facts, enrolled: false, authorizedAt: null };
    expect(resolveTenantLicense(null, end)).toEqual(notEnrolled);
    expect(resolveTenantLicense(checkout, end)).toEqual(notEnrolled);
    expect(resolveTenantLicense({ ...checkout, status: "CANCELED" }, end)).toEqual(notEnrolled);
  });

  it("does not grant access to an enrolled clinic without verified coverage", () => {
    expect(resolveTenantLicense(facts, end)).toEqual(readOnly);
  });

  it.each([["paid", paid], ["trial", trial]] as const)("gives a renewing %s clinic 24 hours to confirm the charge", (reason, current) => {
    const confirming = { mode: "full", reason: "confirming", endsAt: after(24) };
    expect(resolveTenantLicense(current, after(0, -1))).toEqual({ mode: "full", reason, endsAt: end });
    expect(resolveTenantLicense(current, end)).toEqual(confirming);
    expect(resolveTenantLicense(current, after(24, -1))).toEqual(confirming);
    expect(resolveTenantLicense(current, after(24))).toEqual(readOnly);
  });

  it.each([
    ["canceled before the end", { status: "CANCELED", canceledAt: after(-24) }],
    ["canceled without a recorded instant", { status: "CANCELED" }],
    ["not authorized", { authorizedAt: null }],
    ["authorized after the coverage had ended", { authorizedAt: after(0, 1) }],
    ["fully refunded", { coverageRevokedAt: after(0, 1) }],
  ] satisfies [string, Partial<TenantLicenseFacts>][])("gives no confirmation margin to a subscription %s", (_name, override) => {
    for (const current of [paid, trial]) {
      expect(resolveTenantLicense({ ...current, ...override }, after(0, 2))).toEqual(readOnly);
    }
  });

  it("ends grace exactly 48 hours after the first verified rejection, replacing the margin", () => {
    for (const current of [paid, trial]) {
      const rejected: TenantLicenseFacts = { ...current, status: "PAST_DUE", renewalRejectedAt: after(2) };
      const grace = { mode: "full", reason: "grace", endsAt: after(50) };
      expect(resolveTenantLicense(rejected, after(1))).toMatchObject({ reason: "confirming" });
      expect(resolveTenantLicense(rejected, after(2))).toEqual(grace);
      expect(resolveTenantLicense(rejected, after(50, -1))).toEqual(grace);
      expect(resolveTenantLicense(rejected, after(50))).toEqual(readOnly);
      // A rejection whose grace is over leaves nothing to confirm.
      expect(resolveTenantLicense({ ...rejected, renewalRejectedAt: after(-47) }, after(1))).toEqual(readOnly);
    }
  });

  it("does not revoke current coverage because of a rejection", () => {
    const rejected: TenantLicenseFacts = { ...paid, status: "PAST_DUE", renewalRejectedAt: after(-72) };
    expect(resolveTenantLicense(rejected, after(0, -1))).toEqual({ mode: "full", reason: "paid", endsAt: end });
  });

  it("keeps paid or trial coverage after cancellation, but ends the margin and the grace with it", () => {
    for (const [reason, current] of [["paid", paid], ["trial", trial]] as const) {
      const canceled: TenantLicenseFacts = { ...current, status: "CANCELED", canceledAt: after(-24), renewalRejectedAt: after(-1) };
      expect(resolveTenantLicense(canceled, after(0, -1))).toEqual({ mode: "full", reason, endsAt: end });
      expect(resolveTenantLicense(canceled, end)).toEqual(readOnly);
      expect(resolveTenantLicense({ ...current, status: "CANCELED", canceledAt: after(3) }, after(3))).toEqual(readOnly);
    }
  });
});

describe("tenantSuspendedAt", () => {
  it("names one instant that later cancellation does not move", () => {
    const rejected: TenantLicenseFacts = { ...paid, status: "PAST_DUE", renewalRejectedAt: after(2) };
    for (const [current, expected] of [[paid, after(24)], [trial, after(24)], [rejected, after(50)]] as const) {
      expect(tenantSuspendedAt(current, after(24 * 7))).toEqual(expected);
      expect(tenantSuspendedAt({ ...current, status: "CANCELED", canceledAt: after(24 * 5) }, after(24 * 7))).toEqual(expected);
    }
    expect(tenantSuspendedAt({ ...paid, status: "CANCELED", canceledAt: after(-24) }, after(24))).toEqual(end);
    expect(tenantSuspendedAt({ ...paid, status: "CANCELED", canceledAt: after(3) }, after(24))).toEqual(after(3));
  });

  it("always has an instant for a suspended clinic, also when no coverage is left", () => {
    const revokedAt = after(-5);
    expect(tenantSuspendedAt({ ...facts, coverageRevokedAt: revokedAt }, end)).toEqual(revokedAt);
    expect(tenantSuspendedAt({ ...trial, coverageRevokedAt: after(5) }, after(6))).toEqual(after(5));
    expect(tenantSuspendedAt(facts, end)).toEqual(authorizedAt);
  });

  it("is null while the clinic can operate", () => {
    expect(tenantSuspendedAt(paid, end)).toBeNull();
    expect(tenantSuspendedAt(paid, after(24, -1))).toBeNull();
    expect(tenantSuspendedAt({ ...facts, enrolled: false, authorizedAt: null }, end)).toBeNull();
  });
});
