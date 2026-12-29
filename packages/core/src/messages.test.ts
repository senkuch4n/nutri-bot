import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pricesMessage } from "./messages";
import { reasonForAlert } from "./booking-reason";
import { formatDateTime, formatPrice } from "./format";
import * as messages from "./messages";

describe("pricesMessage", () => {
  const head = "💲 *Precios*\n\nConsulta: $ 25.000";
  const tail = "\n\nEscribí *menú* para volver.";

  it.each([undefined, null, "", "OSDE, IOMA"])(
    "no menciona medios de pago, con obras sociales %s",
    (insurances) => {
      const insuranceBlock = insurances ? "\n\n🏥 Obras sociales:\n• OSDE\n• IOMA" : "";

      const message = pricesMessage("Consulta: $ 25.000", insurances);

      expect(message).toBe(`${head}${insuranceBlock}${tail}`);
      expect(message).toContain("Consulta: $ 25.000");
      expect(message).toContain("Escribí *menú* para volver.");
      if (insurances) {
        expect(message).toContain("🏥 Obras sociales:\n• OSDE\n• IOMA");
      } else {
        expect(message).not.toContain("🏥 Obras sociales:");
      }
    },
  );
});

// Hasta que cada consultorio cargue los suyos (HU-037), ningún texto del bot puede traer las condiciones
// de pago de un consultorio en particular.
describe("condiciones de pago fijas", () => {
  const FIXED_TERMS = /tarjeta de (d[eé]bito|cr[eé]dito)|cr[eé]dito:?\s*[uú]nicamente|1 cuota con 10\s?%|10\s?% de inter[eé]s/i;
  const coreSrc = fileURLToPath(new URL(".", import.meta.url));
  const roots = [coreSrc, join(coreSrc, "../../db/domain"), join(coreSrc, "../../../apps/bot/src")];

  it("no están en el código que arma mensajes, prompts ni herramientas del bot", () => {
    const files = roots.flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" })
        .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
        .map((name) => join(dir, name)),
    );
    for (const name of ["messages.ts", "bot-ai.ts", "bot-ai-tools.ts", "botAi.ts", "conversation.ts"]) {
      expect(files.some((file) => file.endsWith(`/${name}`))).toBe(true);
    }

    expect(files.filter((file) => FIXED_TERMS.test(readFileSync(file, "utf8")))).toEqual([]);
  });
});

const startsAt = new Date("2026-10-12T13:00:00Z");
const tz = "America/Argentina/Buenos_Aires";
const currency = "ARS";

const base = { serviceName: "Primera consulta", startsAt, price: 25000, tz, currency };
const fecha = formatDateTime(startsAt, tz);
const precio = formatPrice(25000, currency);
const confirmToday = `Confirmás este turno?\n\n📋 *Primera consulta*\n🗓️ ${fecha} hs\n💲 ${precio}\n\nRespondé *sí* para confirmar o *no* para cancelar.`;

const alertBase = {
  patientName: "Ana Pérez",
  patientPhone: "5490000000031",
  serviceName: "Primera consulta",
  startsAt,
  tz,
};
const alertToday = `🔔 Ana Pérez sacó un turno de Primera consulta para el ${fecha} hs.`;

describe("confirmBooking (HU-013)", () => {
  it("sin motivo es idéntico al texto de antes", () => {
    expect(messages.confirmBooking(base)).toBe(confirmToday);
    expect(messages.confirmBooking({ ...base, reason: null })).toBe(confirmToday);
    expect(messages.confirmBooking({ ...base, reason: "" })).toBe(confirmToday);
  });

  it("con motivo suma la línea después del precio", () => {
    const out = messages.confirmBooking({ ...base, reason: "Quiero bajar de peso, tengo hipotiroidismo" });
    expect(out).toContain(
      `\n💲 ${precio}\n📝 Motivo: Quiero bajar de peso, tengo hipotiroidismo\n\nRespondé`,
    );
  });
});

describe("professionalNewBookingAlert (HU-013)", () => {
  it("sin motivo es idéntico al texto de antes", () => {
    expect(messages.professionalNewBookingAlert(alertBase)).toBe(alertToday);
    expect(messages.professionalNewBookingAlert({ ...alertBase, reason: null })).toBe(alertToday);
    expect(messages.professionalNewBookingAlert({ ...alertBase, reason: "" })).toBe(alertToday);
  });

  it("con motivo corto suma la línea", () => {
    expect(messages.professionalNewBookingAlert({ ...alertBase, reason: "Control" })).toBe(
      `${alertToday}\n📝 Motivo: Control`,
    );
  });

  it("con motivo largo lo recorta", () => {
    const reason = "x".repeat(300);
    const out = messages.professionalNewBookingAlert({ ...alertBase, reason });
    expect(out).toContain(reasonForAlert(reason));
    expect(out).toContain("(completo en el panel)");
    expect(out).not.toContain(reason);
  });
});

describe("textos nuevos de HU-013", () => {
  it("mencionan *saltear* donde corresponde", () => {
    expect(messages.ASK_BOOKING_REASON).toContain("*saltear*");
    expect(messages.BOOKING_REASON_TOO_SHORT).toContain("*saltear*");
    expect(messages.BOOKING_REASON_TEXT_ONLY).toContain("*saltear*");
    expect(messages.BOOKING_REASON_TOO_LONG).toContain("resumís");
  });
});

describe("slotTakenKeepReason (HU-013)", () => {
  it("avisa que se ocupó, que el motivo quedó guardado y ofrece los días", () => {
    const out = messages.slotTakenKeepReason([{ label: "Lunes 12/10" }, { label: "Martes 13/10" }]);
    expect(out.startsWith("Ese horario se acaba de ocupar.")).toBe(true);
    expect(out).toContain("Tu motivo quedó guardado");
    expect(out).toContain(messages.askDay([{ label: "Lunes 12/10" }, { label: "Martes 13/10" }]));
  });
});

describe("reminderMessage (HU-014)", () => {
  const startsAt = new Date("2026-10-15T13:00:00Z");
  const tz = "America/Argentina/Buenos_Aires";

  it("con nombre y frase relativa", () => {
    const out = messages.reminderMessage({ patientName: "Ana", serviceName: "Control", startsAt, tz, when: "mañana" });
    expect(out).toBe(
      `⏰ Hola Ana! Te recuerdo que tenés turno mañana:\n\n📋 Control\n🗓️ ${formatDateTime(startsAt, tz)} hs\n\nSi no podés asistir, escribí *menú* y elegí la opción 2 para cancelar.`,
    );
  });

  it("sin nombre", () => {
    const out = messages.reminderMessage({ patientName: null, serviceName: "Control", startsAt, tz, when: "en una semana" });
    expect(out.startsWith("⏰ Te recuerdo que tenés turno en una semana:")).toBe(true);
  });

  it("regresión: el pedido de confirmación no cambia", () => {
    expect(messages.confirmAttendanceRequest({ serviceName: "Control", startsAt, tz })).toBe(
      `¿Vas a poder venir a tu turno?\n\n📋 Control\n🗓️ ${formatDateTime(startsAt, tz)} hs\n\nRespondé *sí* si vas a venir o *no* si no vas a poder.`,
    );
  });
});

describe("rescheduledNotice (HU-022)", () => {
  const startsAt = new Date("2026-11-05T14:00:00Z");
  const tz = "America/Argentina/Buenos_Aires";

  it("avisa el servicio y el día y la hora nuevos, con la salida para cancelar", () => {
    const out = messages.rescheduledNotice({ serviceName: "Control", startsAt, tz });
    expect(out).toBe(
      `🔄 Tu turno de *Control* cambió de día y hora.\n\n🗓️ Nuevo horario: ${formatDateTime(startsAt, tz)} hs\n\nSi no podés venir, escribí *menú* y elegí la opción 2 para cancelar.`,
    );
  });
});

describe("textos de HU-023 (Mercado Pago)", () => {
  it("DEPOSIT_UNAVAILABLE exacto", () => {
    expect(messages.DEPOSIT_UNAVAILABLE).toBe(
      "No pude generar el link de pago de la seña en este momento. 😕\nTe aviso a la nutricionista para que te contacte y coordinen el turno. También podés escribir *menú* para ver otras opciones.",
    );
  });

  it("professionalDepositUnavailableAlert con nombre y sin nombre (usa el teléfono)", () => {
    expect(
      messages.professionalDepositUnavailableAlert({ patientName: "Ana", patientPhone: "+5493515552345", serviceName: "Primera consulta" }),
    ).toBe(
      "⚠️ Ana quiso reservar *Primera consulta* pero no se pudo generar el link de la seña porque Mercado Pago no está conectado. Conectalo en el panel: Ajustes → Mercado Pago.",
    );
    expect(
      messages.professionalDepositUnavailableAlert({ patientName: null, patientPhone: "+5493515552345", serviceName: "Control" }),
    ).toBe(
      "⚠️ +5493515552345 quiso reservar *Control* pero no se pudo generar el link de la seña porque Mercado Pago no está conectado. Conectalo en el panel: Ajustes → Mercado Pago.",
    );
  });

  it("MERCADOPAGO_DISCONNECTED_ALERT exacto", () => {
    expect(messages.MERCADOPAGO_DISCONNECTED_ALERT).toBe(
      "⚠️ Se desconectó tu cuenta de Mercado Pago en NutriBot, así que por ahora los pacientes no pueden pagar señas. Volvé a conectarla en el panel: Ajustes → Mercado Pago.",
    );
  });
});
