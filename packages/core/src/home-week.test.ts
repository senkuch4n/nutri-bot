import { describe, expect, it } from "vitest";
import { homeWeek, homeWeekRange } from "./home-week";

const tz = "America/Argentina/Buenos_Aires";

describe("homeWeekRange", () => {
  it("de lunes a domingo, en la zona de la profesional", () => {
    const expected = { from: new Date("2026-12-21T03:00:00Z"), to: new Date("2026-12-28T03:00:00Z") };
    for (const day of ["2026-12-21", "2026-12-23", "2026-12-27"]) expect(homeWeekRange(day, tz)).toEqual(expected);
  });
  it("cruza de año", () => {
    expect(homeWeekRange("2027-01-01", tz).from).toEqual(new Date("2026-12-28T03:00:00Z"));
  });
});

describe("homeWeek", () => {
  it("cuenta por día en la zona y sin cancelados ni pendientes de seña", () => {
    const week = homeWeek(
      [
        { startsAt: new Date("2026-12-21T12:00:00Z"), status: "COMPLETED" },
        // 22:30 del miércoles en Argentina: ya es jueves en UTC.
        { startsAt: new Date("2026-12-24T01:30:00Z"), status: "CONFIRMED" },
        { startsAt: new Date("2026-12-23T12:00:00Z"), status: "NO_SHOW" },
        { startsAt: new Date("2026-12-23T13:00:00Z"), status: "CANCELLED" },
        { startsAt: new Date("2026-12-23T14:00:00Z"), status: "AWAITING_PAYMENT" },
        { startsAt: new Date("2026-12-29T12:00:00Z"), status: "CONFIRMED" },
      ],
      "2026-12-23",
      tz,
    );
    expect(week.total).toBe(3);
    expect(week.days.map((d) => d.count)).toEqual([1, 0, 2, 0, 0, 0, 0]);
    expect(week.days.map((d) => d.letter).join("")).toBe("LMMJVSD");
    expect(week.days.map((d) => d.fill)).toEqual([0.5, 0, 1, 0, 0, 0, 0]);
    expect(week.days.filter((d) => d.isToday).map((d) => d.label)).toEqual(["Miércoles 23: 2 turnos"]);
    expect(week.days[0]?.label).toBe("Lunes 21: 1 turno");
    expect(week.days[1]?.label).toBe("Martes 22: sin turnos");
  });
});
