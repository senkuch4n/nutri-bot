import { describe, expect, it } from "vitest";
import { assistantOpening, type UpcomingAppointment } from "./assistant-ideas";

const TZ = "America/Argentina/Buenos_Aires";
const NOW = new Date("2026-12-26T12:00:00Z"); // sábado, 9:00
const at = (iso: string, patientName: string | null = "Ana Ejemplo", awaiting = false): UpcomingAppointment => ({
  startsAt: new Date(`${iso}:00-03:00`),
  patientId: "p1",
  patientName,
  awaiting,
});
const open = (...list: UpcomingAppointment[]) => assistantOpening(list, NOW, TZ);
const labels = (...list: UpcomingAppointment[]) => open(...list).ideas.map((i) => i.question);

describe("assistantOpening", () => {
  it("cuenta lo que queda de hoy y nombra el próximo", () => {
    expect(open(at("2026-12-26T10:30")).line).toBe("Hoy te queda Ana, a las 10:30.");
    expect(open(at("2026-12-26T10:30"), at("2026-12-26T16:00"), at("2026-12-27T09:00")).line).toBe(
      "Hoy te quedan 2 turnos. Sigue Ana, a las 10:30.",
    );
  });

  it("sin turnos hoy habla de mañana, con el día de la zona del consultorio", () => {
    // 23:30 de mañana ya es pasado mañana en UTC.
    expect(open(at("2026-12-27T23:30")).line).toBe("Mañana ves a Ana, a las 23:30.");
    expect(open(at("2026-12-27T09:00"), at("2026-12-27T10:00")).line).toBe("Mañana tenés 2 turnos. Arrancás a las 9:00 con Ana.");
  });

  it("más adelante dice el día; sin turnos no dice nada", () => {
    expect(open(at("2026-12-30T09:00")).line).toBe("Tu próximo turno es el miércoles 30 de diciembre a las 9:00 con Ana.");
    expect(open().line).toBeNull();
  });

  it("sin nombre no lo inventa", () => {
    expect(open(at("2026-12-26T10:30", " ")).line).toBe("Hoy te queda un turno, a las 10:30.");
    expect(open(at("2026-12-26T10:30", null)).ideas[1]).toEqual({
      kind: "patient",
      title: "Un paciente",
      question: "Contame de un paciente",
      prefill: "Contame de ",
    });
  });

  it("saluda según la hora del consultorio", () => {
    const greet = (iso: string) => assistantOpening([], new Date(iso), TZ).greeting;
    expect(greet("2026-12-26T14:59:00Z")).toBe("Buen día");
    expect(greet("2026-12-26T15:00:00Z")).toBe("Buenas tardes");
    expect(greet("2026-12-26T23:00:00Z")).toBe("Buenas noches");
    expect(greet("2026-12-27T07:00:00Z")).toBe("Buenas noches");
  });

  it("cada idea tiene un título corto, y la del paciente trae a quién mostrar", () => {
    const { ideas } = open(at("2026-12-26T10:30"), at("2026-12-28T10:30", "Lucía Muestra", true));
    expect(ideas.map((i) => i.title)).toEqual(["Turnos de hoy", "Ana Ejemplo", "Señas pendientes", "Cobros del mes"]);
    expect(ideas[1]?.patient).toEqual({ id: "p1", name: "Ana Ejemplo" });
  });

  it("las ideas siguen a la agenda", () => {
    expect(labels()).toEqual(["¿Qué turnos tengo mañana?", "Contame de un paciente", "¿Cómo viene mi semana?", "¿Cuánto cobré este mes?"]);
    expect(labels(at("2026-12-26T10:30"), at("2026-12-28T10:30", "Lucía Muestra", true))).toEqual([
      "¿Qué turnos me quedan hoy?",
      "Contame de Ana Ejemplo",
      "¿A quién le falta pagar la seña?",
      "¿Cuánto cobré este mes?",
    ]);
  });
});
