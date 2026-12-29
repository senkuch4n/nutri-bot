import type { PersonId } from "./people.ts";

export type Service = "checkup" | "first" | "followUp";
type Status = "booked" | "done" | "missed";

export interface CalendarEvent {
  person: PersonId;
  time: string;
  service: Service;
  status: Status;
}

export interface CalendarDay {
  day: number;
  events: CalendarEvent[];
  today?: boolean;
  /** El día donde cae el turno del hero. */
  target?: boolean;
}

const at = (time: string, person: PersonId, service: Service, status: Status = "booked"): CalendarEvent => ({ time, person, service, status });

const events: Record<number, CalendarEvent[]> = {
  1: [at("09:00", "camila", "checkup", "done"), at("11:00", "joaquin", "first", "done"), at("17:30", "lucas", "checkup", "missed")],
  2: [at("10:30", "valeria", "checkup"), at("15:00", "andres", "followUp"), at("16:30", "lara", "checkup")],
  3: [at("09:30", "paula", "checkup"), at("12:00", "nahuel", "first")],
  4: [at("10:00", "martin", "first"), at("15:00", "emilia", "followUp")],
  5: [at("10:00", "camila", "checkup"), at("11:30", "joaquin", "followUp"), at("14:00", "emilia", "checkup")],
  10: [at("09:30", "paula", "checkup"), at("11:00", "lucas", "checkup"), at("16:00", "bruno", "first")],
  11: [at("11:30", "valeria", "checkup"), at("17:00", "ana", "followUp")],
  12: [at("10:00", "martin", "first"), at("15:30", "emilia", "followUp")],
  15: [at("09:00", "joaquin", "first"), at("14:30", "lara", "checkup")],
  16: [at("10:30", "andres", "followUp"), at("12:00", "camila", "checkup"), at("17:30", "bruno", "checkup")],
  17: [at("09:30", "nahuel", "followUp")],
  18: [at("10:00", "paula", "checkup"), at("16:00", "lucas", "checkup")],
  19: [at("11:00", "ana", "checkup"), at("15:00", "valeria", "first")],
  22: [at("09:30", "lara", "checkup"), at("12:30", "martin", "followUp")],
  23: [at("10:00", "emilia", "followUp")],
  24: [at("09:00", "joaquin", "first"), at("16:30", "camila", "checkup")],
  25: [at("11:30", "andres", "followUp")],
  26: [at("10:00", "bruno", "checkup"), at("15:30", "paula", "checkup")],
};

export const calendar = {
  month: "Febrero de 2027",
  weekdays: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"],
  days: Array.from({ length: 28 }, (_, i): CalendarDay => {
    const day = i + 1;
    return { day, events: events[day] ?? [], today: day === 2, target: day === 4 };
  }),
};
