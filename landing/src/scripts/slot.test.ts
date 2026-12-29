import { describe, expect, it } from "vitest";
import { appointmentFor, CHAT_SLOTS } from "./slot.ts";

describe("horario elegido en el chat", () => {
  it("ofrece los tres horarios del mensaje", () => {
    expect(CHAT_SLOTS.map((s) => `${s.number}. ${s.time}`)).toEqual(["1. 09:00", "2. 11:30", "3. 16:00"]);
  });

  it("09:00 queda primero en la agenda y en la respuesta del Asistente", () => {
    expect(appointmentFor(0)).toEqual({
      index: 0,
      number: "1",
      time: "09:00",
      calendarRow: 0,
      pushed: [true, true],
      assistantRows: [1, 0, 2],
      first: { time: "09:00", patient: "Sofía Romero" },
      announcement: "Turno agendado: jueves 4 de febrero, 09:00.",
    });
  });

  it("11:30 entra entre los dos turnos que ya estaban", () => {
    const a = appointmentFor(1);
    expect([a.calendarRow, a.pushed, a.assistantRows]).toEqual([1, [false, true], [0, 1, 2]]);
    expect(a.first).toEqual({ time: "10:00", patient: "Martín Quiroga" });
  });

  it("16:00 queda último y no mueve a nadie", () => {
    const a = appointmentFor(2);
    expect([a.time, a.calendarRow, a.pushed, a.assistantRows]).toEqual(["16:00", 2, [false, false], [0, 2, 1]]);
  });

  it("rechaza un horario que no se ofreció", () => {
    expect(() => appointmentFor(3)).toThrow(RangeError);
  });
});
