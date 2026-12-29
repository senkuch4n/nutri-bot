import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CollectedPayment, OwedAppointment, PaymentMonthTotals } from "@nutri-bot/core";

vi.mock("server-only", () => ({}));
vi.mock("./actions", () => ({ collectBalancesAction: vi.fn(), undoPaymentsAction: vi.fn(), registerManualPaymentAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));

import type { AwaitingDeposit, PaymentsScreen } from "./data";
import { PaymentsClient } from "./payments-client";

const person = (name: string) => ({ id: name, name, label: name });
const owed = (id: string, startsAt: string, balance = 15000): OwedAppointment => ({
  appointmentId: id,
  startsAt,
  patient: person(`Debe ${id}`),
  service: "Control",
  balance,
});
const paid = (id: string, paidAt: string, provider: CollectedPayment["provider"] = "manual"): CollectedPayment => ({
  id,
  appointmentId: `t-${id}`,
  paidAt,
  amount: 12000,
  provider,
  patient: person(`Pagó ${id}`),
  service: "Primera consulta",
});
const awaiting: AwaitingDeposit = {
  ...owed("reserva", "2026-12-28T14:00:00Z", 20000),
  deposit: 10000,
  price: 20000,
  expiresAt: "2026-12-25T15:10:00Z",
};

function render(over: { month?: string; owed?: OwedAppointment[]; collected?: CollectedPayment[]; awaiting?: AwaitingDeposit[]; november?: Partial<PaymentMonthTotals> } = {}) {
  const month = over.month ?? "2026-12";
  const rows = over.owed ?? [];
  const collected = over.collected ?? [];
  const months = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map((key) => ({
    key,
    collected: key === month ? collected.reduce((s, p) => s + p.amount, 0) : 0,
    owed: key === month ? rows.reduce((s, o) => s + o.balance, 0) : 0,
    owedCount: key === month ? rows.length : 0,
    ...(key === "2026-11" ? over.november : undefined),
  }));
  const screen: PaymentsScreen = {
    data: { month, currentMonth: "2026-12", months, owed: rows, collected },
    baseline: { label: "Contra el 25 de noviembre", collected: 0 },
    awaiting: over.awaiting ?? [],
    payable: [],
  };
  return renderToStaticMarkup(
    <PaymentsClient {...screen} nowISO="2026-12-25T15:00:00.000Z" todayKey="2026-12-25" tz="America/Argentina/Buenos_Aires" currency="ARS" />,
  ).replace(/\u00a0/g, " ");
}

const section = (html: string, id: string) => new RegExp(`<section[^>]*aria-labelledby="${id}"[\\s\\S]*?(?=<section[^>]*aria-labelledby|$)`).exec(html)?.[0] ?? "";

describe("PaymentsClient", () => {
  it("cobra desde la fila y ofrece «Cobrar todos» recién con dos deudas", () => {
    const one = section(render({ owed: [owed("a", "2026-12-24T14:00:00Z")] }), "por-cobrar");
    expect(one).toContain('aria-label="Cobrar $ 15.000 a Debe a"');
    expect(one).not.toContain("Cobrar todos");
    expect(section(render({ owed: [owed("a", "2026-12-24T14:00:00Z"), owed("b", "2026-12-23T14:00:00Z")] }), "por-cobrar")).toContain("Cobrar todos");
  });

  it("con muchas deudas reparte parejo, hasta ocho por página", () => {
    const rows = Array.from({ length: 20 }, (_, i) => owed(`p${i}`, `2026-12-${String(24 - i).padStart(2, "0")}T14:00:00Z`));
    const html = render({ owed: rows });
    expect(html.match(/aria-label="Cobrar \$/g)).toHaveLength(7);
    expect(html.match(/aria-label="Página \d+"/g)).toHaveLength(3);
  });

  it("la reserva que espera la seña se registra, no se cobra", () => {
    const html = section(render({ awaiting: [awaiting] }), "por-cobrar");
    expect(html).toContain("Seña $ 10.000");
    expect(html).toContain("Registrar seña");
    expect(html).not.toContain('aria-label="Cobrar $');
  });

  it("lo que quedó de meses anteriores lleva a ese mes", () => {
    const html = render({ november: { owed: 64000, owedCount: 4 } });
    expect(section(html, "por-cobrar")).toMatch(/href="\/pagos\?mes=2026-11"[\s\S]*De noviembre[\s\S]*4 turnos[\s\S]*\$ 64\.000/);
    // Mirando noviembre, no se ofrece ir a noviembre.
    expect(render({ month: "2026-11", collected: [paid("x", "2026-11-10T14:00:00Z")] })).not.toContain("De noviembre");
  });

  it("sin deudas dice que nadie debe y no deja un panel vacío", () => {
    const html = render({ collected: [paid("a", "2026-12-24T14:00:00Z")] });
    expect(html).toContain("Nadie te debe en diciembre");
    expect(section(html, "por-cobrar")).toBe("");
  });

  it("lo cobrado va por día, con la suma si hubo más de un pago y la marca de Mercado Pago", () => {
    const html = section(
      render({ collected: [paid("a", "2026-12-25T14:00:00Z"), paid("b", "2026-12-25T13:00:00Z", "mercadopago"), paid("c", "2026-12-24T13:00:00Z")] }),
      "cobrado",
    );
    expect(html).toMatch(/Hoy[\s\S]*\$ 24\.000[\s\S]*Pagó a[\s\S]*Pagó b[\s\S]*Ayer[\s\S]*Pagó c/);
    expect(html.match(/sr-only">Mercado Pago/g)).toHaveLength(1);
  });

  it("un consultorio sin movimientos no compara cero contra cero", () => {
    const html = render();
    expect(html).toContain("Últimos meses");
    expect(html).toContain("Sin cobros en diciembre");
    expect(html).not.toContain("Lo mismo");
    expect(html).not.toContain("Nadie te debe");
  });

  it("no deja pasar al mes que todavía no llegó", () => {
    expect(render()).not.toContain("Mes siguiente");
    expect(render({ month: "2026-11" })).toMatch(/aria-label="Mes siguiente: [^"]*"/);
  });
});
