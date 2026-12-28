import { expect, it } from "vitest";
import { digitSlots } from "./rolling-digits";

it("cada cifra conserva su lugar: solo rueda la que cambia", () => {
  const same = (a: string, b: string) => {
    const before = new Map(digitSlots(a).map((s) => [s.place, s.char]));
    return digitSlots(b).filter((s) => before.get(s.place) === s.char).map((s) => s.char).join("");
  };
  expect(digitSlots("120").map((s) => s.place)).toEqual([2, 1, 0]);
  expect(same("120", "160")).toBe("10");
  expect(same("95", "105")).toBe("5");
  expect(same("37,5", "38,5")).toBe("3,5");
});

it("las unidades siguen siendo las unidades aunque aparezcan o se vayan los decimales", () => {
  const units = (text: string) => digitSlots(text).find((s) => s.place === 0)?.char;
  expect([units("15"), units("22,5"), units("30"), units("1.120,5")]).toEqual(["5", "2", "0", "0"]);
});
