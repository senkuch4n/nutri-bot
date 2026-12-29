// HU-029c (SDD §C.4.1 / §C.6.1): cobros de la suscripción. Lógica pura.
import { describe, expect, it } from "vitest";
import {
  CHARGE_CONFIRMATION_MARGIN_MS,
  SUBSCRIPTION_TEXT,
  assignChargePeriod,
  checkAuthorizedPaymentAgainstSubscription,
  computePaidUntil,
  decideSubscriptionStatus,
  isCardValidationPayment,
  mapAuthorizedPaymentStatus,
  mapPaymentRefundStatus,
  nextChargeStatus,
  parseAuthorizedPayment,
  parseSubscriptionPayment,
  summarizeCharges,
  type ChargeStatusValue,
} from "./subscription-billing";

const d = (s: string) => new Date(s);

describe("parseAuthorizedPayment", () => {
  it("forma de S10: processed + payment approved", () => {
    const p = parseAuthorizedPayment({
      id: 123,
      preapproval_id: "pre-1",
      status: "processed",
      transaction_amount: 60000,
      currency_id: "ARS",
      retry_attempt: 0,
      debit_date: "2027-04-08T15:00:00.000-04:00",
      last_modified: "2027-04-08T15:00:05.000-04:00",
      payment: { id: 999, status: "approved", status_detail: "accredited" },
    });
    expect(p).toEqual({
      id: "123",
      preapprovalId: "pre-1",
      status: "processed",
      paymentId: "999",
      paymentStatus: "approved",
      paymentStatusDetail: "accredited",
      amount: 60000,
      currency: "ARS",
      retryAttempt: 0,
      debitDate: d("2027-04-08T19:00:00.000Z"),
      lastModified: d("2027-04-08T19:00:05.000Z"),
    });
  });
  it("sin pago ni fechas; retry_attempt faltante = 0", () => {
    const p = parseAuthorizedPayment({ id: "7", status: "scheduled" });
    expect(p).toMatchObject({ id: "7", preapprovalId: null, paymentId: null, paymentStatus: null, amount: null, retryAttempt: 0, debitDate: null });
  });
  it("sin id o sin status → null", () => {
    expect(parseAuthorizedPayment({ status: "processed" })).toBeNull();
    expect(parseAuthorizedPayment({ id: 1 })).toBeNull();
    expect(parseAuthorizedPayment(null)).toBeNull();
    expect(parseAuthorizedPayment("x")).toBeNull();
  });
  it("nunca copia datos del pagador", () => {
    const p = parseAuthorizedPayment({ id: 1, status: "processed", payer: { email: "a@b.c" }, payment: { id: 2, status: "approved", payer: { email: "a@b.c" } } });
    expect(JSON.stringify(p)).not.toContain("a@b.c");
  });
});

describe("mapAuthorizedPaymentStatus", () => {
  const m = (status: string, paymentStatus: string | null = null) => mapAuthorizedPaymentStatus({ status, paymentStatus });
  it("tabla", () => {
    expect(m("processed", "approved")).toBe("APPROVED");
    expect(m("processed", "rejected")).toBe("REJECTED");
    expect(m("processed", "pending")).toBe("SCHEDULED");
    expect(m("processed", "in_process")).toBe("SCHEDULED");
    expect(m("recycling")).toBe("RECYCLING");
    expect(m("scheduled")).toBe("SCHEDULED");
    expect(m("cancelled")).toBe("CANCELLED");
  });
  it("desconocido → null", () => {
    expect(m("raro")).toBeNull();
    expect(m("processed", null)).toBeNull();
    expect(m("processed", "otro")).toBeNull();
  });
});

describe("mapPaymentRefundStatus", () => {
  const p = (over: Record<string, unknown>) => ({ status: "approved", statusDetail: null, transactionAmountRefunded: null, transactionAmount: 60000, ...over }) as Parameters<typeof mapPaymentRefundStatus>[0];
  it("parcial real de S12 → null", () => {
    expect(mapPaymentRefundStatus(p({ statusDetail: "partially_refunded", transactionAmountRefunded: 10000 }))).toBeNull();
  });
  it("refunded → REFUNDED", () => expect(mapPaymentRefundStatus(p({ status: "refunded" }))).toBe("REFUNDED"));
  it("approved con devuelto = total → REFUNDED", () => {
    expect(mapPaymentRefundStatus(p({ transactionAmountRefunded: 60000 }))).toBe("REFUNDED");
  });
  it("charged_back → CHARGED_BACK", () => expect(mapPaymentRefundStatus(p({ status: "charged_back" }))).toBe("CHARGED_BACK"));
  it("approved sin devolución u otro status → null", () => {
    expect(mapPaymentRefundStatus(p({}))).toBeNull();
    expect(mapPaymentRefundStatus(p({ status: "rejected" }))).toBeNull();
  });
});

describe("isCardValidationPayment", () => {
  it("el pago de $0 al autorizar", () => {
    expect(isCardValidationPayment({ operation_type: "card_validation", transaction_amount: 0, status: "approved" })).toBe(true);
    expect(isCardValidationPayment({ transaction_amount: 0 })).toBe(true);
    expect(isCardValidationPayment({ operation_type: "card_validation", transaction_amount: 60000 })).toBe(true);
  });
  it("un cobro real o forma desconocida → false", () => {
    expect(isCardValidationPayment({ operation_type: "recurring_payment", transaction_amount: 60000, status: "approved" })).toBe(false);
    expect(isCardValidationPayment(null)).toBe(false);
    expect(isCardValidationPayment("x")).toBe(false);
    expect(isCardValidationPayment({})).toBe(false);
  });
});

describe("nextChargeStatus", () => {
  const n = (c: ChargeStatusValue | null, i: ChargeStatusValue) => nextChargeStatus(c, i);
  it("primer estado", () => expect(n(null, "SCHEDULED")).toBe("SCHEDULED"));
  it("avanza", () => {
    expect(n("SCHEDULED", "APPROVED")).toBe("APPROVED");
    expect(n("REJECTED", "RECYCLING")).toBe("RECYCLING");
    expect(n("RECYCLING", "APPROVED")).toBe("APPROVED");
    expect(n("SCHEDULED", "REJECTED")).toBe("REJECTED");
  });
  it("APPROVED no retrocede", () => {
    for (const s of ["SCHEDULED", "REJECTED", "RECYCLING", "CANCELLED"] as const) expect(n("APPROVED", s)).toBe("APPROVED");
  });
  it("APPROVED → REFUNDED/CHARGED_BACK; los finales no cambian", () => {
    expect(n("APPROVED", "REFUNDED")).toBe("REFUNDED");
    expect(n("APPROVED", "CHARGED_BACK")).toBe("CHARGED_BACK");
    expect(n("REFUNDED", "APPROVED")).toBe("REFUNDED");
    expect(n("REFUNDED", "CHARGED_BACK")).toBe("REFUNDED");
    expect(n("CHARGED_BACK", "REFUNDED")).toBe("CHARGED_BACK");
  });
  it("un SCHEDULED tardío no pisa un rechazo", () => {
    expect(n("REJECTED", "SCHEDULED")).toBe("REJECTED");
    expect(n("RECYCLING", "SCHEDULED")).toBe("RECYCLING");
  });
});

describe("checkAuthorizedPaymentAgainstSubscription", () => {
  const base = { id: "1", preapprovalId: "pre-1", status: "processed", paymentId: null, paymentStatus: null, paymentStatusDetail: null, amount: 60000, currency: "ARS", retryAttempt: 0, debitDate: null, lastModified: null };
  const exp = { preapprovalId: "pre-1", amount: "60000.00", currency: "ARS" };
  it("ok", () => expect(checkAuthorizedPaymentAgainstSubscription(base, exp)).toEqual({ ok: true }));
  it("preapproval, importe y moneda", () => {
    expect(checkAuthorizedPaymentAgainstSubscription({ ...base, preapprovalId: "x" }, exp)).toEqual({ ok: false, reason: "preapproval_mismatch" });
    expect(checkAuthorizedPaymentAgainstSubscription({ ...base, amount: 59999 }, exp)).toEqual({ ok: false, reason: "amount_mismatch" });
    expect(checkAuthorizedPaymentAgainstSubscription({ ...base, amount: null }, exp)).toEqual({ ok: false, reason: "amount_mismatch" });
    expect(checkAuthorizedPaymentAgainstSubscription({ ...base, currency: "USD" }, exp)).toEqual({ ok: false, reason: "currency_mismatch" });
  });
});

describe("assignChargePeriod", () => {
  const monthly = { frequency: 1, frequencyUnit: "MONTHS" as const };
  it("primer cobro con prueba empieza en trialEndsAt", () => {
    expect(assignChargePeriod({ approvedAt: d("2027-04-08T15:05:00Z"), latestValidPeriodEnd: null, trialEndsAt: d("2027-04-08T15:00:00Z"), ...monthly }))
      .toEqual({ periodStart: d("2027-04-08T15:00:00Z"), periodEnd: d("2027-05-08T15:00:00Z") });
  });
  it("primer cobro sin prueba empieza en approvedAt", () => {
    expect(assignChargePeriod({ approvedAt: d("2027-04-01T12:00:00Z"), latestValidPeriodEnd: null, trialEndsAt: null, ...monthly }))
      .toEqual({ periodStart: d("2027-04-01T12:00:00Z"), periodEnd: d("2027-05-01T12:00:00Z") });
  });
  it("renovación encadena: +1 mes exacto", () => {
    expect(assignChargePeriod({ approvedAt: d("2027-05-08T15:00:03Z"), latestValidPeriodEnd: d("2027-05-08T15:00:00Z"), trialEndsAt: d("2027-04-08T15:00:00Z"), ...monthly }))
      .toEqual({ periodStart: d("2027-05-08T15:00:00Z"), periodEnd: d("2027-06-08T15:00:00Z") });
  });
  it("reintento aprobado días tarde: el mes cuenta desde la aprobación, no desde el vencimiento", () => {
    expect(assignChargePeriod({ approvedAt: d("2027-05-12T10:00:00Z"), latestValidPeriodEnd: d("2027-05-08T15:00:00Z"), trialEndsAt: null, ...monthly }))
      .toEqual({ periodStart: d("2027-05-12T10:00:00Z"), periodEnd: d("2027-06-12T10:00:00Z") });
  });
  it("trimestral y anual", () => {
    const from = d("2027-04-01T00:00:00Z");
    expect(assignChargePeriod({ approvedAt: from, latestValidPeriodEnd: null, trialEndsAt: null, frequency: 3, frequencyUnit: "MONTHS" }).periodEnd).toEqual(d("2027-07-01T00:00:00Z"));
    expect(assignChargePeriod({ approvedAt: from, latestValidPeriodEnd: null, trialEndsAt: null, frequency: 12, frequencyUnit: "MONTHS" }).periodEnd).toEqual(d("2028-04-01T00:00:00Z"));
  });

  describe("margen de confirmación (X11, 2026-12-23)", () => {
    const due = d("2027-05-08T15:00:00Z");
    const lastPaid = { latestValidPeriodEnd: due, trialEndsAt: null };
    const assign = (approvedAt: string, anchor: { latestValidPeriodEnd: Date | null; trialEndsAt: Date | null } = lastPaid) =>
      assignChargePeriod({ approvedAt: d(approvedAt), ...anchor, ...monthly });
    it.each([
      ["el último período pago", lastPaid],
      ["el fin de la prueba", { latestValidPeriodEnd: null, trialEndsAt: due }],
    ])("desde %s: antes y hasta 24 h exactas después encadena; 1 ms más y cuenta desde la aprobación", (_, anchor) => {
      const chained = { periodStart: due, periodEnd: d("2027-06-08T15:00:00Z") };
      expect(CHARGE_CONFIRMATION_MARGIN_MS).toBe(24 * 60 * 60 * 1000);
      expect(assign("2027-05-02T10:00:00Z", anchor)).toEqual(chained);
      expect(assign("2027-05-09T15:00:00.000Z", anchor)).toEqual(chained);
      expect(assign("2027-05-09T15:00:00.001Z", anchor)).toEqual({ periodStart: d("2027-05-09T15:00:00.001Z"), periodEnd: d("2027-06-09T15:00:00.001Z") });
    });
    it("mes salteado: cuenta desde la aprobación, también minutos antes de que termine el mes encadenado", () => {
      expect(assign("2027-06-08T15:05:00Z")).toEqual({ periodStart: d("2027-06-08T15:05:00Z"), periodEnd: d("2027-07-08T15:05:00Z") });
      expect(assign("2027-06-08T14:55:00Z")).toEqual({ periodStart: d("2027-06-08T14:55:00Z"), periodEnd: d("2027-07-08T14:55:00Z") });
    });
  });
});

describe("computePaidUntil", () => {
  const c = (status: ChargeStatusValue, end: string | null) => ({ status, periodEnd: end ? d(end) : null });
  it("vacío o sin aprobados → null", () => {
    expect(computePaidUntil([])).toBeNull();
    expect(computePaidUntil([c("REJECTED", null)])).toBeNull();
  });
  it("máximo periodEnd de los APPROVED", () => {
    expect(computePaidUntil([c("APPROVED", "2027-05-08T00:00:00Z"), c("APPROVED", "2027-06-08T00:00:00Z")])).toEqual(d("2027-06-08T00:00:00Z"));
  });
  it("devuelto el último → baja al anterior; devuelto uno del medio → sin cambio", () => {
    expect(computePaidUntil([c("APPROVED", "2027-05-08T00:00:00Z"), c("REFUNDED", "2027-06-08T00:00:00Z")])).toEqual(d("2027-05-08T00:00:00Z"));
    expect(computePaidUntil([c("REFUNDED", "2027-05-08T00:00:00Z"), c("APPROVED", "2027-06-08T00:00:00Z")])).toEqual(d("2027-06-08T00:00:00Z"));
    expect(computePaidUntil([c("CHARGED_BACK", "2027-05-08T00:00:00Z")])).toBeNull();
  });
});

describe("summarizeCharges + decideSubscriptionStatus", () => {
  const ch = (status: ChargeStatusValue, debit: string, approved: string | null = null) => ({ status, approvedAt: approved ? d(approved) : null, debitDate: d(debit), createdAt: d(debit) });
  const decide = (current: "TRIALING" | "ACTIVE" | "PAST_DUE", charges: ReturnType<typeof ch>[], trialGranted = true) =>
    decideSubscriptionStatus({ current, mpStatus: "authorized", trialGranted, charges: summarizeCharges(charges), cancelRequestedRecently: false });
  it("sin cobros", () => expect(summarizeCharges([])).toEqual({ everApproved: false, latestOutcome: null }));
  it("SCHEDULED/CANCELLED no cuentan", () => {
    expect(summarizeCharges([ch("SCHEDULED", "2027-05-01T00:00:00Z"), ch("CANCELLED", "2027-05-02T00:00:00Z")])).toEqual({ everApproved: false, latestOutcome: null });
  });
  it("TRIALING → ACTIVE con el primer cobro aprobado", () => {
    expect(decide("TRIALING", [ch("APPROVED", "2027-04-08T00:00:00Z", "2027-04-08T00:00:05Z")])).toMatchObject({ kind: "set", status: "ACTIVE" });
  });
  it("ACTIVE → PAST_DUE con el último rechazado; RECYCLING también", () => {
    const base = ch("APPROVED", "2027-04-08T00:00:00Z", "2027-04-08T00:00:05Z");
    expect(decide("ACTIVE", [base, ch("REJECTED", "2027-05-08T00:00:00Z")])).toMatchObject({ status: "PAST_DUE" });
    expect(decide("ACTIVE", [base, ch("RECYCLING", "2027-05-08T00:00:00Z")])).toMatchObject({ status: "PAST_DUE" });
  });
  it("PAST_DUE → ACTIVE con el reintento aprobado", () => {
    const base = ch("APPROVED", "2027-04-08T00:00:00Z", "2027-04-08T00:00:05Z");
    expect(decide("PAST_DUE", [base, ch("APPROVED", "2027-05-08T00:00:00Z", "2027-05-10T00:00:00Z")])).toMatchObject({ status: "ACTIVE" });
  });
  it("ACTIVE con el último devuelto sigue ACTIVE (outcome approved)", () => {
    const s = summarizeCharges([ch("APPROVED", "2027-04-08T00:00:00Z", "2027-04-08T00:00:05Z"), ch("REFUNDED", "2027-05-08T00:00:00Z", "2027-05-08T00:00:05Z")]);
    expect(s).toEqual({ everApproved: true, latestOutcome: "approved" });
    expect(decide("ACTIVE", [ch("REFUNDED", "2027-05-08T00:00:00Z", "2027-05-08T00:00:05Z")])).toMatchObject({ status: "ACTIVE" });
  });
});

describe("textos de cobros", () => {
  const T = SUBSCRIPTION_TEXT;
  it("títulos y estados", () => {
    expect(T.chargesTitle).toBe("Últimos cobros");
    expect(T.chargeStatus).toEqual({ SCHEDULED: "Programado", APPROVED: "Aprobado", REJECTED: "Rechazado", RECYCLING: "Reintentando", CANCELLED: "Anulado", REFUNDED: "Devuelto", CHARGED_BACK: "Contracargo" });
  });
  it("rejectionReason: conocidos y default", () => {
    expect(T.rejectionReason("cc_rejected_insufficient_amount")).toBe("fondos insuficientes");
    expect(T.rejectionReason(null)).toBe("el medio de pago fue rechazado");
    expect(T.rejectionReason("algo_nuevo")).toBe("el medio de pago fue rechazado");
  });
});

describe("parseSubscriptionPayment", () => {
  it("la parcial real de S12", () => {
    expect(parseSubscriptionPayment({ id: 55, status: "approved", status_detail: "partially_refunded", transaction_amount: 60000, transaction_amount_refunded: 10000, payer: { email: "a@b.c" } }))
      .toEqual({ id: "55", status: "approved", statusDetail: "partially_refunded", transactionAmount: 60000, transactionAmountRefunded: 10000 });
  });
  it("sin id o status → null", () => {
    expect(parseSubscriptionPayment({ status: "approved" })).toBeNull();
    expect(parseSubscriptionPayment(null)).toBeNull();
  });
});
