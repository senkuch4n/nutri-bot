// HU-017b-2 (SDD 9-2): lo que hace el bot con cada servicio, en la tarjeta del servicio.
import { describe, expect, it } from "vitest";
import { formatPrice } from "./format";
import * as messages from "./messages";
import { SERVICE_TEXT, matchesServiceName, serviceBotSteps } from "./service-summary";

const base = {
  name: "Antropometría",
  price: 10000,
  requiresDeposit: false,
  depositKind: null,
  depositValue: null,
  prepInstructions: null,
  prepLeadHours: null,
  asksReason: false,
  reminders: [],
} as const;

const ctx = { currency: "ARS", tz: "America/Argentina/Buenos_Aires", now: new Date("2026-12-24T15:00:00Z") };
type Service = Parameters<typeof serviceBotSteps>[0];
const steps = (s: Service) => serviceBotSteps(s, ctx).map(({ when, what }) => ({ when, what }));
const sent = (s: Service) => serviceBotSteps(s, ctx).map((step) => step.messages);

describe("serviceBotSteps", () => {
  it("todo apagado → sin pasos", () => {
    expect(steps(base)).toEqual([]);
  });

  it("al reservar: motivo y seña en un solo paso", () => {
    expect(
      steps({ ...base, asksReason: true, requiresDeposit: true, depositKind: "PERCENT", depositValue: 50 }),
    ).toEqual([{ when: "Al reservar", what: "Pide motivo y seña del 50\u00a0%" }]);
  });

  it("seña fija con formatPrice en la moneda de la profesional", () => {
    expect(steps({ ...base, requiresDeposit: true, depositKind: "FIXED", depositValue: 5000 })).toEqual([
      { when: "Al reservar", what: `Pide seña de ${formatPrice(5000, "ARS")}` },
    ]);
  });

  it("seña apagada no se menciona aunque tenga tipo y valor guardados", () => {
    expect(steps({ ...base, depositKind: "PERCENT", depositValue: 50 })).toEqual([]);
  });

  it("los avisos van del más lejano al más cercano al turno, sin importar cómo estén guardados", () => {
    expect(
      steps(
        {
          ...base,
          prepInstructions: "Vení en ayunas",
          prepLeadHours: 48,
          reminders: [
            { amount: 24, unit: "HOURS", asksConfirmation: false },
            { amount: 3, unit: "DAYS", asksConfirmation: true },
          ],
        },
      ),
    ).toEqual([
      { when: "3 días antes", what: "Pide confirmar" },
      { when: "48 h antes", what: "Manda recomendaciones" },
      { when: "24 h antes", what: "Recuerda el turno" },
    ]);
  });

  it("recordatorio y recomendaciones con la misma anticipación comparten el paso", () => {
    expect(
      steps(
        {
          ...base,
          prepInstructions: "Vení en ayunas",
          prepLeadHours: 24,
          reminders: [{ amount: 1, unit: "DAYS", asksConfirmation: false }],
        },
      ),
    ).toEqual([{ when: "1 día antes", what: "Recuerda el turno y manda recomendaciones" }]);
  });

  it("recomendaciones en blanco o sin anticipación no cuentan: el bot no las manda", () => {
    expect(steps({ ...base, prepInstructions: "   ", prepLeadHours: 24 })).toEqual([]);
    expect(steps({ ...base, prepInstructions: "Vení en ayunas" })).toEqual([]);
  });
});

describe("serviceBotSteps: los mensajes son los del bot", () => {
  // Ejemplo: un día hábil a las 10:00, dos semanas después de `now` (el 07/01/2027 es jueves).
  const startsAt = new Date("2027-01-07T13:00:00Z");
  const appt = { serviceName: "Antropometría", startsAt, tz: ctx.tz };

  it("al reservar: el motivo y después la seña con su monto", () => {
    const [messagesSent] = sent({ ...base, asksReason: true, requiresDeposit: true, depositKind: "PERCENT", depositValue: 50 });
    expect(messagesSent).toHaveLength(2);
    expect(messagesSent![0]).toBe(messages.ASK_BOOKING_REASON);
    expect(messagesSent![1]).toContain(`Seña: ${formatPrice(5000, "ARS")}`);
  });

  it("cada aviso usa su plantilla, con el día contado desde que sale", () => {
    expect(
      sent({
        ...base,
        prepInstructions: "Vení en ayunas",
        prepLeadHours: 24,
        reminders: [
          { amount: 3, unit: "DAYS", asksConfirmation: true },
          { amount: 24, unit: "HOURS", asksConfirmation: false },
        ],
      }),
    ).toEqual([
      [messages.confirmAttendanceRequest(appt)],
      [
        messages.reminderMessage({ ...appt, patientName: "Ana", when: "mañana" }),
        messages.prepInstructionsMessage({ ...appt, instructions: "Vení en ayunas" }),
      ],
    ]);
  });

  it("el turno de ejemplo no cae en fin de semana", () => {
    const saturday = { ...ctx, now: new Date("2026-12-26T15:00:00Z") };
    const [step] = serviceBotSteps({ ...base, reminders: [{ amount: 1, unit: "HOURS", asksConfirmation: false }] }, saturday);
    expect(step!.messages[0]).toContain("lunes 11 de enero, 10:00");
  });
});

describe("matchesServiceName", () => {
  it("busca por palabras, sin tildes ni mayúsculas; vacío muestra todo", () => {
    expect(matchesServiceName("Nutrición deportiva", "NUTRICION")).toBe(true);
    expect(matchesServiceName("Nutrición deportiva", "dep nutri")).toBe(true);
    expect(matchesServiceName("Nutrición deportiva", "control")).toBe(false);
    expect(matchesServiceName("Nutrición deportiva", "  ")).toBe(true);
  });
});

describe("SERVICE_TEXT", () => {
  it("contadores", () => {
    expect(SERVICE_TEXT.active(4)).toBe("Activos (4)");
    expect(SERVICE_TEXT.paused(1)).toBe("Pausados (1)");
  });
});
