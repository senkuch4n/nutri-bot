// Apertura del Asistente: el saludo, qué viene en la agenda, en una frase, y qué conviene preguntar ahora. Sale de los turnos ya
// cargados, sin consultar a la IA.
import { appointmentDayAtTime, firstName } from "./agenda";
import { dayKeyInTz, formatInTimeZone } from "./time";

/** Turno futuro, confirmado o esperando la seña (los mismos que cuenta el Asistente al responder). */
export interface UpcomingAppointment {
  startsAt: Date;
  awaiting: boolean;
  patientId: string;
  patientName: string | null;
}

export type AssistantIdeaKind = "day" | "deposit" | "week" | "billing" | "patient";

export interface AssistantIdea {
  kind: AssistantIdeaKind;
  title: string;
  /** Lo que se le pregunta al Asistente. */
  question: string;
  /** Si está, no se pregunta: queda escrito en el campo para completar. */
  prefill?: string;
  /** Para mostrar su avatar. */
  patient?: { id: string; name: string };
}

export interface AssistantOpening {
  greeting: string;
  /** null si no hay turnos por venir. */
  line: string | null;
  ideas: AssistantIdea[];
}

const count = (n: number) => (n === 1 ? "1 turno" : `${n} turnos`);

function nextKey(dayKey: string): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

function greetingAt(now: Date, tz: string): string {
  const hour = Number(formatInTimeZone(now, tz, "H"));
  if (hour >= 5 && hour < 12) return "Buen día";
  return hour >= 12 && hour < 20 ? "Buenas tardes" : "Buenas noches";
}

/** `upcoming` va en orden de inicio. */
export function assistantOpening(upcoming: readonly UpcomingAppointment[], now: Date, tz: string): AssistantOpening {
  const todayKey = dayKeyInTz(now, tz);
  const onDay = (key: string) => upcoming.filter((a) => dayKeyInTz(a.startsAt, tz) === key).length;
  const today = onDay(todayKey);
  const tomorrow = onDay(nextKey(todayKey));
  const next = upcoming[0];

  let line: string | null = null;
  if (next) {
    const name = firstName(next.patientName);
    const time = `a las ${formatInTimeZone(next.startsAt, tz, "H:mm")}`;
    const withName = name ? ` con ${name}` : "";
    if (today === 1) line = `Hoy te queda ${name ?? "un turno"}, ${time}.`;
    else if (today > 1) line = `Hoy te quedan ${count(today)}. ${name ? `Sigue ${name},` : "El próximo es"} ${time}.`;
    else if (tomorrow === 1) line = name ? `Mañana ves a ${name}, ${time}.` : `Mañana tenés un turno, ${time}.`;
    else if (tomorrow > 1) line = `Mañana tenés ${count(tomorrow)}. Arrancás ${time}${withName}.`;
    else line = `Tu próximo turno es el ${appointmentDayAtTime(next.startsAt, now, tz)}${withName}.`;
  }

  const known = upcoming.find((a) => a.patientName?.trim());
  const patientName = known?.patientName?.trim();
  return {
    greeting: greetingAt(now, tz),
    line,
    ideas: [
      today > 0
        ? { kind: "day", title: "Turnos de hoy", question: "¿Qué turnos me quedan hoy?" }
        : { kind: "day", title: "Turnos de mañana", question: "¿Qué turnos tengo mañana?" },
      known && patientName
        ? {
            kind: "patient",
            title: patientName,
            question: `Contame de ${patientName}`,
            patient: { id: known.patientId, name: patientName },
          }
        : { kind: "patient", title: "Un paciente", question: "Contame de un paciente", prefill: "Contame de " },
      upcoming.some((a) => a.awaiting)
        ? {
            kind: "deposit",
            title: "Señas pendientes",
            question: "¿A quién le falta pagar la seña?",
          }
        : { kind: "week", title: "Esta semana", question: "¿Cómo viene mi semana?" },
      { kind: "billing", title: "Cobros del mes", question: "¿Cuánto cobré este mes?" },
    ],
  };
}
