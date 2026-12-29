import { describe, expect, it } from "vitest";
import { shiftDayKey } from "./reschedule";

describe("shiftDayKey", () => {
  it("mueve el día calendario, cruzando mes y año", () => {
    expect(shiftDayKey("2026-11-05", 1)).toBe("2026-11-06");
    expect(shiftDayKey("2026-11-30", 1)).toBe("2026-12-01");
    expect(shiftDayKey("2027-01-01", -1)).toBe("2026-12-31");
  });
});
