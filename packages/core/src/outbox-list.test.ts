import { describe, expect, it } from "vitest";
import { OUTBOX_TEXT } from "./outbox-text";
import { groupBroadcasts, outboxDayLabel, outboxProgressText, outboxRowStatus, type BroadcastGroupInput } from "./outbox-list";

const TZ = "America/Argentina/Cordoba";
const NOW = new Date("2026-12-24T21:54:00Z");
const AT = new Date("2026-12-24T13:00:00Z");

const group = (over: Partial<BroadcastGroupInput>): BroadcastGroupInput => ({
  id: "a", toJid: "1@s.whatsapp.net", body: "Vacaciones", createdAt: AT, status: "SENT", count: 1, lastError: null, ...over,
});

describe("groupBroadcasts", () => {
  it("un aviso es una sola fila, con cuántos hay en cada estado y un id que no cambia con el avance", () => {
    const rows = groupBroadcasts([
      group({ status: "PENDING", count: 9, id: "b" }),
      group({ status: "SENT", count: 17, id: "a" }),
      group({ status: "FAILED", count: 1, id: "c", lastError: "boom" }),
    ]);
    expect(rows).toEqual([
      { id: "a", toJid: "1@s.whatsapp.net", body: "Vacaciones", createdAt: AT, lastError: "boom", total: 27, counts: { PENDING: 9, SENT: 17, FAILED: 1 } },
    ]);
  });

  it("no junta avisos con otro texto ni mandados en otro momento", () => {
    const rows = groupBroadcasts([
      group({}),
      group({ body: "Feriado" }),
      group({ createdAt: new Date(AT.getTime() + 1) }),
    ]);
    expect(rows).toHaveLength(3);
  });
});

describe("estado de una fila", () => {
  it("por enviar mientras falte alguno; si no, lo que falló; si no, enviado", () => {
    expect(outboxRowStatus({ PENDING: 1, SENT: 5, FAILED: 2 })).toBe("PENDING");
    expect(outboxRowStatus({ PENDING: 0, SENT: 5, FAILED: 2 })).toBe("FAILED");
    expect(outboxRowStatus({ PENDING: 0, SENT: 5, FAILED: 0 })).toBe("SENT");
  });

  it("un aviso a medias dice cuántos salieron; uno parejo usa el texto común", () => {
    expect(outboxProgressText({ PENDING: 9, SENT: 18, FAILED: 0 })).toBe("18 de 27 enviados");
    expect(outboxProgressText({ PENDING: 0, SENT: 25, FAILED: 2 })).toBe("25 de 27 enviados");
    expect(outboxProgressText({ PENDING: 27, SENT: 0, FAILED: 0 })).toBe("Por enviar");
    expect(outboxProgressText({ PENDING: 0, SENT: 1, FAILED: 0 })).toBe("Enviado");
    expect(outboxProgressText({ PENDING: 0, SENT: 0, FAILED: 1 })).toBe("No se envió");
  });
});

it("outboxDayLabel: hoy, ayer y la fecha en la zona del consultorio (con el año si es otro)", () => {
  expect(outboxDayLabel(AT, NOW, TZ)).toBe("Hoy");
  // 02:48 UTC del 24 es todavía el 23 en Córdoba.
  expect(outboxDayLabel(new Date("2026-12-24T02:48:00Z"), NOW, TZ)).toBe("Ayer");
  expect(outboxDayLabel(new Date("2026-11-25T18:50:00Z"), NOW, TZ)).toBe("Miércoles 25 de noviembre");
  expect(outboxDayLabel(new Date("2025-11-25T18:50:00Z"), NOW, TZ)).toBe("Martes 25 de noviembre de 2025");
});

it("textos de Avisos", () => {
  expect(OUTBOX_TEXT.waiting(0)).toBe("Los mensajes salen cuando lo conectes.");
  expect(OUTBOX_TEXT.waiting(1)).toBe("Hay 1 mensaje que sale cuando lo conectes.");
  expect(OUTBOX_TEXT.waiting(11)).toBe("Hay 11 mensajes que salen cuando lo conectes.");
  expect(OUTBOX_TEXT.crowd(27)).toBe("pacientes por WhatsApp");
});
