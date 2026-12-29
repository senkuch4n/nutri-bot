import { describe, expect, it } from "vitest";
import {
  applyCollection,
  collectedByDay,
  collectedPages,
  matchesPaymentQuery,
  owedWhen,
  paymentWhen,
  paymentDifference,
  paymentMonthBaseline,
  paymentMonthWindow,
  revertCollection,
  summarizePaymentMonths,
  type OwedAppointment,
  type PaymentsMonth,
} from "./payment-month";

const TZ = "America/Argentina/Buenos_Aires";
const NOW = "2026-12-25T15:00:00.000Z";
const patient = (id: string, name: string | null = id) => ({ id, name, label: name ?? "+54 9 351 555-2345" });
const owed = (id: string, balance: number, startsAt = "2026-12-24T14:00:00.000Z"): OwedAppointment => ({
  appointmentId: id,
  startsAt,
  patient: patient(id),
  service: "Consulta",
  balance,
});
const DECEMBER: PaymentsMonth = {
  month: "2026-12",
  currentMonth: "2026-12",
  months: [
    { key: "2026-11", collected: 155000, owed: 160000, owedCount: 10 },
    { key: "2026-12", collected: 10000, owed: 25000.5, owedCount: 2 },
  ],
  owed: [owed("a", 15000.5), owed("b", 10000)],
  collected: [
    { id: "p0", appointmentId: "z", paidAt: "2026-12-03T14:00:00.000Z", amount: 10000, provider: "manual", patient: patient("z"), service: "Consulta" },
  ],
};
const NOVEMBER: PaymentsMonth = { ...DECEMBER, month: "2026-11", collected: [], months: [
  { key: "2026-11", collected: 155000, owed: 30000, owedCount: 2 },
  { key: "2026-12", collected: 10000, owed: 0, owedCount: 0 },
], owed: [owed("n1", 15000, "2026-11-11T14:00:00.000Z"), owed("n2", 15000, "2026-11-10T14:00:00.000Z")] };

describe("cobrar en pantalla antes de que conteste el servidor", () => {
  it("pasa el saldo de por cobrar a cobrado, en los totales y en las listas", () => {
    const next = applyCollection(DECEMBER, ["a"], NOW);
    expect(next.owed.map((o) => o.appointmentId)).toEqual(["b"]);
    expect(next.collected[0]).toMatchObject({ appointmentId: "a", amount: 15000.5, provider: "manual", paidAt: NOW });
    expect(next.months[1]).toEqual({ key: "2026-12", collected: 25000.5, owed: 10000, owedCount: 1 });
    expect(next.months[0]).toEqual(DECEMBER.months[0]);
  });

  it("si el servidor ya lo trae cobrado, no lo cuenta dos veces", () => {
    const next = applyCollection(DECEMBER, ["a"], NOW);
    expect(applyCollection(next, ["a"], NOW)).toBe(next);
  });

  it("cobrar hoy una deuda de noviembre baja lo de noviembre y suma en diciembre", () => {
    const next = applyCollection(NOVEMBER, ["n1"], NOW);
    expect(next.months).toEqual([
      { key: "2026-11", collected: 155000, owed: 15000, owedCount: 1 },
      { key: "2026-12", collected: 25000, owed: 0, owedCount: 0 },
    ]);
    expect(next.collected).toEqual([]); // la lista de noviembre es de lo cobrado en noviembre
  });

  it.each([["diciembre", DECEMBER, ["a", "b"]], ["noviembre", NOVEMBER, ["n1"]]] as const)("deshacer en %s vuelve exactamente a lo de antes", (_n, state, ids) => {
    const rows = state.owed.filter((o) => (ids as readonly string[]).includes(o.appointmentId));
    expect(revertCollection(applyCollection(state, ids, NOW), rows)).toEqual(state);
    expect(revertCollection(state, rows)).toBe(state); // ya estaba pendiente: nada que deshacer
  });

  it("deshacer no se lleva un pago de Mercado Pago que entró mientras tanto", () => {
    const paid = applyCollection(DECEMBER, ["a"], NOW);
    const mp = { ...paid.collected[0]!, id: "mp", provider: "mercadopago" as const, appointmentId: "x", amount: 500 };
    const next = revertCollection({ ...paid, collected: [mp, ...paid.collected] }, [DECEMBER.owed[0]!]);
    expect(next.collected.map((p) => p.id)).toEqual(["mp", "p0"]);
  });
});

describe("meses", () => {
  it("seis meses que terminan en el que corre, o en el que se mira si es más viejo", () => {
    expect(paymentMonthWindow("2026-12", "2026-12")).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(paymentMonthWindow("2026-08", "2026-12")[0]).toBe("2026-07");
    expect(paymentMonthWindow("2026-03", "2026-12")).toEqual(["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03"]);
  });

  it("lo cobrado va en el mes del pago y lo que falta en el del turno, en la hora de la profesional", () => {
    const months = summarizePaymentMonths(
      ["2026-11", "2026-12"],
      [
        { paidAt: new Date("2026-12-01T02:00:00Z"), amount: 0.1 }, // 30 de noviembre, 23:00
        { paidAt: new Date("2026-11-05T12:00:00Z"), amount: 0.2 },
        { paidAt: new Date("2026-12-10T12:00:00Z"), amount: 100 },
      ],
      [{ startsAt: new Date("2026-11-10T12:00:00Z"), balance: 15 }, { startsAt: new Date("2026-11-11T12:00:00Z"), balance: 5 }],
      TZ,
    );
    expect(months).toEqual([
      { key: "2026-11", collected: 0.3, owed: 20, owedCount: 2 },
      { key: "2026-12", collected: 100, owed: 0, owedCount: 0 },
    ]);
  });

  const paid = (iso: string, amount: number) => ({ paidAt: new Date(iso), amount });
  const payments = [
    paid("2026-10-31T12:00:00Z", 140000),
    paid("2026-11-20T12:00:00Z", 125000),
    paid("2026-11-26T02:30:00Z", 30000),
    paid("2026-11-28T12:00:00Z", 99),
    paid("2026-12-02T12:00:00Z", 7),
  ];
  const baseline = (month: string, now: string) =>
    paymentMonthBaseline({ month, currentMonth: "2026-12", payments, now: new Date(now), tz: TZ });

  it("el mes en curso se compara con el anterior hasta el mismo día", () => {
    expect(baseline("2026-12", NOW)).toEqual({ label: "Contra el 25 de noviembre", collected: 155000 });
    expect(baseline("2026-12", "2026-12-20T15:00:00Z")).toEqual({ label: "Contra el 20 de noviembre", collected: 125000 });
    expect(baseline("2026-12", "2026-12-31T15:00:00Z")).toEqual({ label: "Contra el 30 de noviembre", collected: 155099 });
  });

  it("un mes cerrado se compara con el anterior entero", () => {
    expect(baseline("2026-11", NOW)).toEqual({ label: "Contra octubre", collected: 140000 });
  });

  it("la diferencia dice cuánto y para qué lado", () => {
    expect(paymentDifference(125000, 155000, "ARS")).toBe("$\u00a030.000 menos");
    expect(paymentDifference(0.3, 0.1, "ARS")).toBe("$\u00a00,20 más");
    expect(paymentDifference(5, 5, "ARS")).toBe("Lo mismo");
  });
});

describe("listas", () => {
  it("lo cobrado por día, con el total solo si hubo más de un pago", () => {
    const pay = (id: string, paidAt: string, amount: number) => ({ ...DECEMBER.collected[0]!, id, paidAt, amount });
    const days = collectedByDay(
      [pay("1", NOW, 100), pay("2", "2026-12-24T20:00:00Z", 50.5), pay("3", "2026-12-24T12:00:00Z", 50), pay("4", "2026-12-03T12:00:00Z", 1)],
      TZ,
      "2026-12-25",
    );
    expect(days.map((d) => [d.label, d.total, d.rows.length])).toEqual([["Hoy", null, 1], ["Ayer", 100.5, 2], ["Jueves 3", null, 1]]);
  });

  it("cuándo fue el turno que se debe", () => {
    const at = (iso: string) => owedWhen(new Date(iso), new Date(NOW), TZ);
    expect(at("2026-12-25T12:00:00Z")).toBe("Hoy, 9:00");
    expect(at("2026-12-24T14:00:00Z")).toBe("Ayer, 11:00");
    expect(at("2026-12-03T21:30:00Z")).toBe("Jueves 3, 18:30");
  });

  it("busca por paciente, servicio o teléfono, sin tildes", () => {
    const row = { patient: patient("1", "Joaquín Medina"), service: "Antropometría" };
    expect(["", "joaquin", "medina joa", "antropo", "joaquín antro"].every((q) => matchesPaymentQuery(row, q))).toBe(true);
    expect(matchesPaymentQuery(row, "sosa")).toBe(false);
    expect(matchesPaymentQuery({ patient: patient("2", null), service: "Control" }, "3515552345")).toBe(true);
  });
});

describe("paymentWhen", () => {
  const tz = "America/Argentina/Buenos_Aires";
  const now = new Date("2026-12-25T15:00:00Z");
  it.each([
    ["2026-12-25T21:30:00Z", "Hoy, 18:30"],
    ["2026-12-26T14:00:00Z", "Mañana, 11:00"],
    ["2026-12-24T14:00:00Z", "Ayer, 11:00"],
    ["2026-12-21T21:00:00Z", "Lunes 21, 18:00"],
    ["2026-11-30T14:00:00Z", "30 de noviembre, 11:00"],
    // 1 de enero a las 01:30 UTC todavía es 31 de diciembre en Buenos Aires.
    ["2027-01-01T01:30:00Z", "Jueves 31, 22:30"],
    ["2027-01-04T14:00:00Z", "4 de enero, 11:00"],
  ])("%s → %s", (at, text) => expect(paymentWhen(new Date(at), now, tz)).toBe(text));
});

describe("collectedPages", () => {
  const days = (...sizes: number[]) => sizes.map((n, i) => ({ key: `d${i}`, rows: Array.from({ length: n }, (_, j) => `${i}.${j}`) }));
  const sizes = (pages: { rows: string[] }[][]) => pages.map((p) => p.reduce((n, d) => n + d.rows.length, 0));

  it("reparte parejo: once días de un cobro son 6 y 5, no 10 y 1", () => {
    expect(sizes(collectedPages(days(...Array<number>(11).fill(1)), 10))).toEqual([6, 5]);
  });

  it("lo que entra en una página no se parte, y sin cobros no hay páginas", () => {
    expect(sizes(collectedPages(days(3, 2), 10))).toEqual([5]);
    expect(collectedPages([], 10)).toEqual([]);
  });

  it("nunca corta un día, no pierde ninguno y no deja páginas vacías", () => {
    for (const shape of [[25, 1, 1], [1, 1, 25], [1, 30, 1], [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]]) {
      const input = days(...shape);
      const pages = collectedPages(input, 10);
      expect(pages.flat()).toEqual(input);
      expect(pages.every((p) => p.length > 0)).toBe(true);
    }
  });
});
