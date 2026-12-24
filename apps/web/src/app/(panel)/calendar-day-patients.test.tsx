import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./calendar-day-panel", () => ({ statusClass: (s: string) => `appt-event--${s.toLowerCase()}` }));

import { CalendarDayPatients } from "./calendar-day-patients";
import type { DayAppointment } from "./calendar-day-panel";

const turno = (name: string, status = "CONFIRMED"): DayAppointment => ({
  id: name,
  start: "2026-12-24T09:00:00-03:00",
  end: "2026-12-24T10:00:00-03:00",
  status,
  patientId: name,
  patientName: name,
  patientLabel: name,
  serviceName: "Control",
  serviceColor: "#16a34a",
  hasFullPayment: false,
  hasNote: false,
});
const initials = (items: DayAppointment[]) =>
  [...renderToStaticMarkup(<CalendarDayPatients items={items} />).matchAll(/initials">([A-Z]*)</g)].map((m) => m[1]);

describe("CalendarDayPatients", () => {
  it("un día sin turnos no lleva avatares", () => {
    expect(renderToStaticMarkup(<CalendarDayPatients items={[]} />)).toBe("");
  });

  it("un avatar por pastilla, en el mismo orden y con su estado", () => {
    const items = [turno("Ana Uno"), turno("Beto Dos", "NO_SHOW")];
    expect(initials(items)).toEqual(["AU", "BD"]);
    expect(renderToStaticMarkup(<CalendarDayPatients items={items} />)).toContain("appt-event--no_show");
  });

  it("los de «+N más» no suman avatares", () => {
    const items = [turno("Ana Uno"), turno("Beto Dos"), turno("Caro Tres"), turno("Dani Lopez")];
    expect(initials(items)).toEqual(["AU", "BD", "CT"]);
    expect(renderToStaticMarkup(<CalendarDayPatients items={items} />)).toContain("data-more");
  });
});
