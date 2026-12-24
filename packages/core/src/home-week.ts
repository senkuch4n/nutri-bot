// La semana en el Inicio: turnos por día, de lunes a domingo, en la zona de la profesional.
import { countAgendaDay } from "./agenda";
import type { AppointmentStatusLike } from "./patient-summary";
import { dayKeyInTz, fromZonedTime } from "./time";

const DAY_NAMES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"] as const;

export interface HomeWeekDay {
  key: string;
  /** "L", "M", … */
  letter: string;
  /** "Miércoles 23: 2 turnos". */
  label: string;
  count: number;
  /** 0 a 1, relativo al día con más turnos. */
  fill: number;
  isToday: boolean;
}

export interface HomeWeek {
  total: number;
  days: HomeWeekDay[];
}

function addDaysToKey(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mondayOf(dayKey: string): string {
  return addDaysToKey(dayKey, -((new Date(`${dayKey}T00:00:00Z`).getUTCDay() + 6) % 7));
}

/** [lunes 0:00, lunes siguiente 0:00) de la semana de `todayKey`. */
export function homeWeekRange(todayKey: string, tz: string): { from: Date; to: Date } {
  const monday = mondayOf(todayKey);
  return {
    from: fromZonedTime(`${monday}T00:00:00`, tz),
    to: fromZonedTime(`${addDaysToKey(monday, 7)}T00:00:00`, tz),
  };
}

/** Turnos por día con el criterio de countAgendaDay (sin cancelados ni los que esperan la seña). */
export function homeWeek(
  appts: readonly { startsAt: Date; status: AppointmentStatusLike }[],
  todayKey: string,
  tz: string,
): HomeWeek {
  const monday = mondayOf(todayKey);
  const counts = DAY_NAMES.map((_, i) => {
    const key = addDaysToKey(monday, i);
    return countAgendaDay(appts.filter((a) => dayKeyInTz(a.startsAt, tz) === key), new Date(0)).total;
  });
  const max = Math.max(1, ...counts);
  return {
    total: counts.reduce((sum, n) => sum + n, 0),
    days: DAY_NAMES.map((name, i) => {
      const key = addDaysToKey(monday, i);
      const count = counts[i] ?? 0;
      const text = count === 0 ? "sin turnos" : count === 1 ? "1 turno" : `${count} turnos`;
      return { key, letter: name[0]!, label: `${name} ${Number(key.slice(8))}: ${text}`, count, fill: count / max, isToday: key === todayKey };
    }),
  };
}
