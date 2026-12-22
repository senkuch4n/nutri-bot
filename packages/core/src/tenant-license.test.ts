import { describe, expect, it } from "vitest";
import { resolveTenantLicense, type TenantLicenseFacts } from "./tenant-license";

const at = new Date("2026-12-05T12:00:00Z");
const endsAt = new Date("2026-12-05T09:00:00-03:00");
const beforeEnd = new Date(at.getTime() - 1);
const facts: TenantLicenseFacts = {
  enrolled: true,
  status: "PENDING",
  trialEndsAt: null,
  paidUntil: null,
  renewalRejectedAt: null,
};

const readOnly = { mode: "read_only", reason: "suspended" };

describe("resolveTenantLicense", () => {
  it("keeps a clinic operating until a checkout is authorized, even if it was abandoned", () => {
    const notEnrolled = { mode: "full", reason: "not_enrolled" };
    expect(resolveTenantLicense(null, at)).toEqual(notEnrolled);
    expect(resolveTenantLicense({ ...facts, enrolled: false }, at)).toEqual(notEnrolled);
    expect(resolveTenantLicense({ ...facts, enrolled: false, status: "CANCELED" }, at)).toEqual(notEnrolled);
  });

  it("does not lift the suspension of an enrolled clinic that opens a new checkout", () => {
    expect(resolveTenantLicense(facts, at)).toEqual(readOnly);
  });

  it("uses the verified trial boundary, including equivalent instants in different zones", () => {
    const trial = { ...facts, status: "TRIALING" as const, trialEndsAt: endsAt };
    expect(resolveTenantLicense(trial, beforeEnd)).toEqual({ mode: "full", reason: "trial", endsAt });
    expect(resolveTenantLicense(trial, at)).toEqual(readOnly);
  });

  it("requires current verified coverage and does not revoke it for a failed renewal", () => {
    const paid = { ...facts, status: "ACTIVE" as const, paidUntil: endsAt };
    expect(resolveTenantLicense(paid, beforeEnd)).toEqual({ mode: "full", reason: "paid", endsAt });
    expect(resolveTenantLicense(paid, at)).toEqual(readOnly);
    expect(resolveTenantLicense({ ...paid, status: "PAST_DUE" }, beforeEnd)).toEqual({
      mode: "full", reason: "paid", endsAt,
    });
    expect(resolveTenantLicense({ ...paid, paidUntil: null }, beforeEnd)).toEqual(readOnly);
  });

  it("ends grace exactly 48 hours after the first verified renewal rejection", () => {
    const rejected = {
      ...facts,
      status: "PAST_DUE" as const,
      renewalRejectedAt: new Date("2026-12-03T12:00:00Z"),
    };
    expect(resolveTenantLicense(rejected, beforeEnd)).toEqual({ mode: "full", reason: "grace", endsAt });
    expect(resolveTenantLicense(rejected, at)).toEqual(readOnly);
    expect(resolveTenantLicense(rejected, new Date("2026-12-03T11:59:59.999Z"))).toEqual(readOnly);
  });

  it("keeps the verified trial until its end after cancellation", () => {
    const canceled = { ...facts, status: "CANCELED" as const, trialEndsAt: endsAt };
    expect(resolveTenantLicense(canceled, beforeEnd)).toEqual({ mode: "full", reason: "trial", endsAt });
    expect(resolveTenantLicense(canceled, at)).toEqual(readOnly);
  });

  it("preserves paid access after cancellation but never grants cancellation grace", () => {
    const canceled = {
      ...facts,
      status: "CANCELED" as const,
      paidUntil: endsAt,
      renewalRejectedAt: beforeEnd,
    };
    expect(resolveTenantLicense(canceled, beforeEnd)).toEqual({ mode: "full", reason: "paid", endsAt });
    expect(resolveTenantLicense(canceled, at)).toEqual(readOnly);
  });
});
