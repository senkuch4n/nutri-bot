import { describe, expect, it } from "vitest";
import { addAssistantCard, toAssistantCard, type AssistantCard } from "./assistant-cards";
import { parseAssistantText } from "./assistant-text";

const card = (tool: string, args: Record<string, unknown>, result: unknown) => toAssistantCard(tool, args, result, "UTC");

describe("toAssistantCard", () => {
  it("turnos: agrupa por día, marca la seña y cuenta todos aunque muestre 8", () => {
    const row = (fecha: string, estado = "CONFIRMED") => ({ paciente: "Ana", servicio: "Consulta", fecha, estado });
    const c = card("turnos_agenda", {}, [
      row("jueves 1 de enero, 09:00", "AWAITING_PAYMENT"),
      ...Array.from({ length: 9 }, () => row("viernes 2 de enero, 10:00")),
    ]);
    expect(c).toMatchObject({ kind: "appointments", total: 10 });
    const days = (c as Extract<AssistantCard, { kind: "appointments" }>).days;
    expect(days.map((d) => [d.day, d.items.length])).toEqual([["jueves 1 de enero", 1], ["viernes 2 de enero", 7]]);
    expect(days[0]!.items[0]).toEqual({ time: "09:00", patient: "Ana", service: "Consulta", awaiting: true });
  });

  it("cobros: el «hasta» a las 00:00 es el día anterior", () => {
    expect(card("resumen_facturacion", { desde: "2026-12-01T00:00:00Z", hasta: "2027-01-01T00:00:00Z" }, { total: "$ 150", cantidad_pagos: 2 }))
      .toEqual({ kind: "billing", total: "$ 150", payments: 2, range: "Del 1/12/2026 al 31/12/2026" });
  });

  it("ficha: solo los datos que hay, y nunca antecedentes ni teléfono", () => {
    const c = card("resumen_paciente", { patientId: "p1" }, {
      nombre: "Ana", telefono: "351", archivada_el: null, antecedentes: "diabetes", edad_anios: 30, ultimo_peso_kg: 61.5, plan_activo: null,
    });
    expect(c).toEqual({
      kind: "patient", id: "p1", name: "Ana", archived: false,
      facts: [{ label: "Edad", value: "30 años" }, { label: "Último peso", value: "61,5 kg" }],
    });
  });

  it("sin tarjeta si falló, vino vacío o es una búsqueda", () => {
    expect(card("resumen_paciente", {}, { error: "Paciente no encontrado" })).toBeNull();
    expect(card("turnos_agenda", {}, [])).toBeNull();
    expect(card("buscar_paciente", {}, [{ id: "p1" }])).toBeNull();
  });
});

describe("addAssistantCard", () => {
  const billing = (total: string): AssistantCard => ({ kind: "billing", total, payments: 1, range: "" });
  it("no repite y conserva las últimas tres", () => {
    const cards = ["1", "2", "2", "3", "4"].reduce<AssistantCard[]>((all, t) => addAssistantCard(all, billing(t)), []);
    expect(cards.map((c) => c.kind === "billing" && c.total)).toEqual(["2", "3", "4"]);
    expect(addAssistantCard(cards, null)).toEqual(cards);
  });
});

describe("parseAssistantText", () => {
  it("párrafos, listas, títulos y negrita", () => {
    expect(parseAssistantText("## Hoy\n\nTenés **2** turnos:\n- Ana\n2. Luz")).toEqual([
      { marker: null, parts: [{ text: "Hoy", bold: true }] },
      { marker: null, parts: [{ text: "Tenés ", bold: false }, { text: "2", bold: true }, { text: " turnos:", bold: false }] },
      { marker: "•", parts: [{ text: "Ana", bold: false }] },
      { marker: "2.", parts: [{ text: "Luz", bold: false }] },
    ]);
  });
  it("un asterisco suelto queda como texto", () => {
    expect(parseAssistantText("2 ** 3 <b>")).toEqual([{ marker: null, parts: [{ text: "2 ** 3 <b>", bold: false }] }]);
  });
});
