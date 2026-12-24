import { describe, expect, it } from "vitest";
import {
  NO_OWN_ACCESS, isAwaitingFirstCharge, numaAccessDeadline, resolveTenantLicense, tenantAccessEndsAt, tenantSuspendedAt,
  type OwnAccessFacts, type TenantLicenseFacts,
} from "./tenant-license";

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

// HU-036 (SDD §4.2). `end` is when the 30 days of Numa end.
const numaTrial = { startedAt: after(-30 * 24), endsAt: end };
/** Billing on for months and nothing else of its own, unless a test says so. */
const own = (over: Partial<OwnAccessFacts> = {}): OwnAccessFacts => ({ ...NO_OWN_ACCESS, billingEnabledAt: after(-90 * 24), ...over });
const onTrial = own({ trial: numaTrial });
/** Billing switched on 5 hours before the trial ends: she has until 67 hours after it. */
const switchedOn = { trial: numaTrial, billingEnabledAt: after(-5) };
const billingOff = { billingEnabledAt: null };
const full = (reason: string, endsAt?: Date) => ({ mode: "full", reason, ...(endsAt ? { endsAt } : {}) });
const trialEnded = { mode: "read_only", reason: "trial_ended" };

const checkout: TenantLicenseFacts = { ...facts, enrolled: false, authorizedAt: null };
/** Card added during the trial: whole free days, so the first charge comes 12 hours after it ends. */
const aligned: TenantLicenseFacts = { ...facts, status: "TRIALING", authorizedAt: after(-48), trialEndsAt: after(12) };
/** Canceled, it only keeps what the clinic already had (§4.4). */
const alignedCanceled: TenantLicenseFacts = { ...aligned, status: "CANCELED", canceledAt: after(-24), trialEndsAt: end };
const alignedRejected: TenantLicenseFacts = { ...aligned, status: "PAST_DUE", renewalRejectedAt: after(13) };
/** Authorized with the trial already over. */
const late: TenantLicenseFacts = { ...facts, authorizedAt: after(30) };
const paidThenCanceled: TenantLicenseFacts = { ...paid, status: "CANCELED", canceledAt: after(-24) };
const refunded: TenantLicenseFacts = { ...facts, status: "ACTIVE", coverageRevokedAt: after(-5) };

describe("precedence table (HU-036)", () => {
  it.each<[string, TenantLicenseFacts | null, Partial<OwnAccessFacts>, Date, object, object]>([
    ["1: paid, whatever else is true", paid, { exempt: true, billingEnabledAt: null, trial: numaTrial }, end, full("paid", end), full("exempt")],
    ["2: exempt, also over a trial of its subscription", trial, { exempt: true, billingEnabledAt: null }, end, full("exempt"), full("exempt")],
    ["3: trial of the subscription", aligned, { trial: numaTrial, billingEnabledAt: null }, after(12), full("trial", after(12)), full("billing_off")],
    ["4: trial of Numa", null, { trial: numaTrial, billingEnabledAt: null }, end, full("numa_trial", end), full("billing_off")],
    ["5: billing off, for a suspended clinic", refunded, billingOff, end, full("billing_off"), full("billing_off")],
    ["6: 72 hours since billing was switched on", null, switchedOn, after(67), full("billing_deadline", after(67)), trialEnded],
    ["7: 24 hours to confirm the first charge", aligned, { trial: numaTrial }, after(36), full("confirming", after(36)), readOnly],
    ["8: 48 hours since its verified rejection", alignedRejected, { trial: numaTrial }, after(61), full("grace", after(61)), readOnly],
    ["9: neither authorized nor with a trial of Numa", checkout, {}, end, full("not_enrolled"), full("not_enrolled")],
    ["10: the trial of Numa ended without a subscription", null, { trial: numaTrial }, end, full("numa_trial", end), trialEnded],
    ["11: anything else", paidThenCanceled, {}, end, full("paid", end), readOnly],
  ])("row %s, 1 ms before the limit and at the limit", (_row, current, owned, limit, before, atLimit) => {
    expect(resolveTenantLicense(current, new Date(+limit - 1), own(owned))).toEqual(before);
    expect(resolveTenantLicense(current, limit, own(owned))).toEqual(atLimit);
  });

  it.each([
    ["the deadline over the margin", aligned, -5, full("billing_deadline", after(67))],
    ["the margin over the deadline", aligned, -50, full("confirming", after(36))],
    ["the deadline over the grace", alignedRejected, -5, full("billing_deadline", after(67))],
    ["the grace over the deadline", alignedRejected, -20, full("grace", after(61))],
    ["the deadline when both end together", aligned, -36, full("billing_deadline", after(36))],
  ])("rows 6 to 8, the one that ends later wins: %s", (_name, current, enabledHour, expected) => {
    expect(resolveTenantLicense(current, after(13), own({ trial: numaTrial, billingEnabledAt: after(enabledHour) }))).toEqual(expected);
  });

  it("the 15:40 of the story: full at 15:39:59.999 and read-only at 15:40", () => {
    const endsAt = new Date("2027-01-21T15:40:00-03:00");
    const owned = own({ trial: { startedAt: new Date("2026-12-22T15:40:00-03:00"), endsAt } });
    expect(resolveTenantLicense(null, new Date("2027-01-21T15:39:59.999-03:00"), owned)).toEqual(full("numa_trial", endsAt));
    expect(resolveTenantLicense(null, endsAt, owned)).toEqual(trialEnded);
  });

  it.each<[string, TenantLicenseFacts | null, Partial<OwnAccessFacts>, Date, object]>([
    ["trial over without a card", checkout, { trial: numaTrial }, end, trialEnded],
    ["trial over with an abandoned checkout", { ...checkout, status: "CANCELED" }, { trial: numaTrial }, end, trialEnded],
    ["checkout open during the trial", checkout, { trial: numaTrial }, after(0, -1), full("numa_trial", end)],
    ["checkout abandoned during the trial", { ...checkout, status: "CANCELED" }, { trial: numaTrial }, after(0, -1), full("numa_trial", end)],
    ["aligned and canceled, or with another checkout open: no rounding day nor margin", alignedCanceled, { trial: numaTrial }, end, trialEnded],
    ["aligned and canceled, within the 72 hours", alignedCanceled, switchedOn, after(67, -1), full("billing_deadline", after(67))],
    ["first charge rejected with the margin already over", { ...alignedRejected, renewalRejectedAt: after(42) }, { trial: numaTrial }, after(42), full("grace", after(90))],
    ["canceled within the grace", { ...alignedRejected, status: "CANCELED", canceledAt: after(20), trialEndsAt: end }, { trial: numaTrial }, after(20), trialEnded],
    ["canceled within the grace and the 72 hours", { ...alignedRejected, status: "CANCELED", canceledAt: after(20), trialEndsAt: end }, switchedOn, after(20), full("billing_deadline", after(67))],
    ["authorized with the trial over, charge unverified", late, { trial: numaTrial, firstChargePendingSince: after(30) }, after(30), readOnly],
    ["authorized with the trial over, within the 72 hours", late, { ...switchedOn, firstChargePendingSince: after(30) }, after(67, -1), full("billing_deadline", after(67))],
    ["authorized with the trial over, after canceling an aligned one", alignedCanceled, { trial: numaTrial, firstChargePendingSince: after(30) }, after(30), readOnly],
    ["authorized with the trial over, charge rejected: no grace", { ...late, status: "PAST_DUE" }, { trial: numaTrial }, after(31), readOnly],
    ["the same, after canceling an aligned one", alignedCanceled, { trial: numaTrial, firstChargeRejectedAt: after(31) }, after(31), readOnly],
    ["fully refunded with an active subscription", refunded, { trial: numaTrial }, end, readOnly],
    ["fully refunded and canceled: she did pay", { ...refunded, status: "CANCELED", canceledAt: after(-4) }, { trial: numaTrial }, end, readOnly],
    ["exempt with its first charge pending", late, { exempt: true, firstChargePendingSince: after(30) }, after(31), full("exempt")],
    ["exempt with its first charge rejected", { ...late, status: "PAST_DUE" }, { exempt: true }, after(31), full("exempt")],
    ["paid and canceled, no coverage left, billing off", paidThenCanceled, billingOff, after(24 * 90), full("billing_off")],
    ["paid and canceled, billing just switched on", paidThenCanceled, { billingEnabledAt: after(24) }, after(96, -1), full("billing_deadline", after(96))],
    ["paid and canceled, 72 hours after switching billing on", paidThenCanceled, { billingEnabledAt: after(24) }, after(96), readOnly],
    ["renewal rejected more than 48 hours ago, billing off", { ...paid, status: "PAST_DUE", renewalRejectedAt: after(1) }, billingOff, after(50), full("billing_off")],
    ["back with paid days (D11): no cut until its first charge", { ...paid, paidUntil: after(12) }, {}, after(12, -1), full("paid", after(12))],
    ["back with paid days (D11): 24 hours to confirm it", { ...paid, paidUntil: after(12) }, {}, after(36, -1), full("confirming", after(36))],
    ["back with paid days (D11) and canceled again: only the days already paid", paidThenCanceled, {}, end, readOnly],
    ["billing switched off and on again: another 72 hours", null, { trial: numaTrial, billingEnabledAt: after(200) }, after(272, -1), full("billing_deadline", after(272))],
  ])("%s", (_name, current, owned, at, expected) => {
    expect(resolveTenantLicense(current, at, own(owned))).toEqual(expected);
  });
});

describe("until when it can operate, and since when it cannot (HU-036)", () => {
  it.each<[string, TenantLicenseFacts | null, Partial<OwnAccessFacts>, Date | null]>([
    ["exempt", late, { exempt: true }, null],
    ["billing off", aligned, { trial: numaTrial, billingEnabledAt: null }, null],
    ["neither authorized nor with a trial", checkout, {}, null],
    ["trial of Numa", null, { trial: numaTrial }, end],
    ["72 hours", null, switchedOn, after(67)],
    ["first charge on its way", aligned, { trial: numaTrial }, after(36)],
    ["first charge rejected", alignedRejected, { trial: numaTrial }, after(61)],
    ["first charge rejected, with a later deadline", alignedRejected, switchedOn, after(67)],
  ])("tenantAccessEndsAt: %s", (_name, current, owned, expected) => {
    expect(tenantAccessEndsAt(current, after(13), own(owned))).toEqual(expected);
  });

  it("the deadline exists only with billing on, and is the later one", () => {
    expect(numaAccessDeadline(own({ trial: numaTrial, billingEnabledAt: null }))).toBeNull();
    expect(numaAccessDeadline(own(switchedOn))).toEqual(after(67));
    expect(numaAccessDeadline(onTrial)).toEqual(end);
    expect(numaAccessDeadline(own({ billingEnabledAt: end }))).toEqual(after(72));
  });

  it("the first charge of a late authorization is awaited for exactly 24 hours", () => {
    const pending = own({ firstChargePendingSince: end });
    expect(isAwaitingFirstCharge(pending, after(24, -1))).toBe(true);
    expect(isAwaitingFirstCharge(pending, after(24))).toBe(false);
    expect(isAwaitingFirstCharge(onTrial, end)).toBe(false);
  });

  // The six paths of §4.2, in hours since the trial ended: what changes and when, and [when it is announced, since when it
  // is suspended]. A suspension is announced once per instant, and not while its first charge can still arrive (§4.7).
  const awaiting = (hour: number): Partial<OwnAccessFacts> => ({ firstChargePendingSince: after(hour) });
  const deadlineAt48 = { billingEnabledAt: after(-24) };
  const again = (hour: number): TenantLicenseFacts => ({ ...facts, authorizedAt: after(hour) });
  const canceledAgain = (from: number, to: number): TenantLicenseFacts => ({ ...again(from), status: "CANCELED", canceledAt: after(to) });
  const paidFrom = (hour: number): TenantLicenseFacts => ({ ...again(hour - 1), status: "ACTIVE", paidUntil: after(hour + 30 * 24) });
  const graceOver = { ...alignedRejected, status: "CANCELED", canceledAt: after(70), trialEndsAt: end } satisfies TenantLicenseFacts;
  const refundedAt60: TenantLicenseFacts = { ...aligned, status: "ACTIVE", coverageRevokedAt: after(60) };
  const canceledAt62: TenantLicenseFacts = { ...refundedAt60, status: "CANCELED", canceledAt: after(62), trialEndsAt: end };
  it.each<[string, [number, TenantLicenseFacts | null, Partial<OwnAccessFacts>?][], [number, number][]]>([
    ["trial over, authorizes and the charge is verified in an hour", [[0, null], [10, again(10), awaiting(10)], [11, paidFrom(11)]], [[0, 0]]],
    ["trial over, authorizes and cancels three times", [
      [0, null], [10, again(10), awaiting(10)], [12, canceledAgain(10, 12)], [40, again(40), awaiting(40)], [70, canceledAgain(40, 70)],
      [80, again(80), awaiting(80)], [81, canceledAgain(80, 81)],
    ], [[0, 0]]],
    ["trial over, authorizes and the charge never arrives", [[0, null], [10, again(10), awaiting(10)]], [[0, 0]]],
    ["authorizes an hour before the deadline, verified two hours later", [
      [0, null, deadlineAt48], [47, again(47), { ...deadlineAt48, ...awaiting(47) }], [49, paidFrom(49), deadlineAt48],
    ], []],
    ["the same, but the charge never arrives", [[0, null, deadlineAt48], [47, again(47), { ...deadlineAt48, ...awaiting(47) }]], [[71, 48]]],
    ["first charge rejected, grace over, cancels and authorizes another", [
      [0, aligned], [13, alignedRejected], [70, graceOver], [80, graceOver, awaiting(80)],
    ], [[61, 61]]],
    ["full refund, cancels, comes back and pays", [
      [0, aligned], [13, paidFrom(13)], [60, refundedAt60], [62, canceledAt62], [65, canceledAt62, awaiting(65)], [66, paidFrom(66)],
    ], [[60, 60]]],
  ])("announces once: %s", (_name, path, expected) => {
    const announced = new Map<number, number>();
    for (let hour = 0; hour < 200; hour += 0.25) {
      const [, current, owned] = path.filter(([from]) => from <= hour).at(-1)!;
      const now = own({ trial: numaTrial, ...owned });
      const since = tenantSuspendedAt(current, after(hour), now);
      expect(since === null).toBe(resolveTenantLicense(current, after(hour), now).mode === "full");
      if (since && !isAwaitingFirstCharge(now, after(hour)) && !announced.has(+since)) announced.set(+since, hour);
    }
    expect([...announced].map(([since, hour]) => [hour, (since - +end) / HOUR])).toEqual(expected);
  });
});

describe("generated comparison with the table (HU-036)", () => {
  let seed = 36;
  const pick = <V>(...options: V[]): V => {
    seed = (seed * 48_271) % 2_147_483_647; // always the same sequence
    return options[Math.floor((seed / 2_147_483_647) * options.length)]!;
  };
  // Now is `end`. Every 12 hours, so limits coincide often, and sometimes 1 ms off.
  const past = () => after(-12 * pick(0, 1, 2, 3, 4, 5, 6, 8, 10), pick(0, 0, -1));
  const around = () => after(12 * pick(-6, -5, -4, -3, -2, -1, 0, 1, 2), pick(0, 0, -1, 1));

  function randomClinic(): [TenantLicenseFacts | null, OwnAccessFacts] {
    const trialEnd = pick(null, around(), around()), billingEnabledAt = pick(null, after(-9_999), after(-9_999), past());
    const [paidUntil, trialEndsAt] = pick([null, null], [around(), null], [null, around()], [around(), around()]);
    const covered = +(paidUntil ?? 0) || +(trialEndsAt ?? 0), exempt = !trialEnd && !covered && pick(true, false);
    const own = { ...NO_OWN_ACCESS, exempt, billingEnabledAt, trial: trialEnd && { startedAt: after(-9_999), endsAt: trialEnd } };
    if (!covered && pick(true, false)) return [pick(null, checkout), own];

    const authorizedAt = covered ? new Date(Math.min(+end, Math.max(+(paidUntil ?? 0), +(trialEndsAt ?? 0))) - pick(0, 24, 480) * HOUR) : past();
    const since = () => new Date(Math.max(+authorizedAt, +past()));
    const canceledAt = pick(null, null, since()), rejectedAt = covered ? pick(null, since()) : null;
    const renewalRejectedAt = rejectedAt && canceledAt && canceledAt <= rejectedAt ? null : rejectedAt; // once canceled, none is recorded
    const status = canceledAt ? "CANCELED" : renewalRejectedAt ? "PAST_DUE" : paidUntil ? "ACTIVE" : trialEndsAt ? "TRIALING" : "PENDING";
    const coverageRevokedAt = covered ? pick(null, null, null, since()) : null;
    const open = status === "PENDING" ? authorizedAt : canceledAt && pick(null, past()); // canceled: another one, authorized later
    const firstCharge = pick({ firstChargePendingSince: open }, { firstChargeRejectedAt: open });
    return [{ enrolled: true, status, authorizedAt, canceledAt, trialEndsAt, paidUntil, renewalRejectedAt, coverageRevokedAt }, { ...own, ...firstCharge }];
  }

  /** The table of the SDD, row by row and with its letters, for what was known at `t`: mode, reason and end. */
  function table(facts: TenantLicenseFacts | null, own: OwnAccessFacts, t: number): [string, string, number?] {
    const until = (date?: Date | null) => (date ? +date : -Infinity), when = (date?: Date | null) => (date ? +date : Infinity);
    const P = until(facts?.paidUntil), F = until(facts?.trialEndsAt), T = until(own.trial?.endsAt), E = when(own.billingEnabledAt);
    const authorized = when(facts?.authorizedAt), canceled = when(facts?.canceledAt), rejected = when(facts?.renewalRejectedAt);
    const revoked = when(facts?.coverageRevokedAt);
    const another = canceled <= t ? Math.min(when(own.firstChargePendingSince), when(own.firstChargeRejectedAt)) : Infinity;
    const last = Math.max(P, F), awaited = authorized <= last && t < canceled && t < rejected && (t < revoked || revoked < last);
    const extensions: [string, number][] = [
      ["billing_deadline", Math.max(T, E + 72 * HOUR)],
      ["confirming", awaited ? last + 24 * HOUR : -Infinity],
      ["grace", rejected <= t && t < canceled ? rejected + 48 * HOUR : -Infinity],
    ];
    const [extension, extendedEnd] = extensions.sort(([, a], [, b]) => b - a)[0]!;
    if (t < P) return ["full", "paid", P];
    if (own.exempt) return ["full", "exempt"];
    if (t < F) return ["full", "trial", F];
    if (t < T) return ["full", "numa_trial", T];
    if (E === Infinity) return ["full", "billing_off"];
    if (t < extendedEnd) return ["full", extension, extendedEnd];
    if (t < authorized && !own.trial) return ["full", "not_enrolled"];
    const leftWithoutPaying = canceled <= t && P === -Infinity && t < revoked && t < another;
    return ["read_only", own.trial && (t < authorized || leftWithoutPaying) ? "trial_ended" : "suspended"];
  }

  it("agrees on the access, until when it lasts and since when it is suspended", () => {
    const seen: Record<string, number> = {}, wrong: unknown[] = [], now = +end;
    for (let i = 0; i < 5_000; i++) {
      const [current, owned] = randomClinic(), [mode, reason, endsAt] = table(current, owned, now);
      seen[reason] = (seen[reason] ?? 0) + 1;
      // Before a refund, the coverage it took away was running.
      const operates = (t: number) => table(current, owned, t)[0] === "full" || t < +(current?.coverageRevokedAt ?? 0);
      const limits = [...Object.values({ ...current, ...owned, ...owned.trial })].filter((value) => value instanceof Date)
        .flatMap((date) => [0, 24, 48, 72].map((hours) => +date + hours * HOUR)).sort((a, b) => a - b);
      const cut = limits.find((t) => t > now && !operates(t)), since = limits.filter((t) => t <= now && operates(t - 1) && !operates(t)).at(-1);

      const license = resolveTenantLicense(current, end, owned), suspendedAt = tenantSuspendedAt(current, end, owned);
      const actual = [license.mode, license.reason, "endsAt" in license ? +license.endsAt : undefined, suspendedAt?.getTime()];
      if (license.mode === "full") actual.push(tenantAccessEndsAt(current, end, owned)?.getTime());
      const expected = mode === "full" ? [mode, reason, endsAt, undefined, cut] : [mode, reason, undefined, since];
      if (actual.join() !== expected.join()) wrong.push({ current, owned, actual, expected });
    }
    expect(wrong.slice(0, 3)).toEqual([]);
    expect(Object.keys(seen)).toHaveLength(11);
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
  });
});
