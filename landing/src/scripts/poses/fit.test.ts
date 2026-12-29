import { expect, it } from "vitest";
import { fitPhone } from "./fit.ts";
import { MOBILE } from "./mobile.ts";

const heroY = (screens: number) => fitPhone(MOBILE, screens).tracks.phone.at[0]![1];

it("en pantallas bajas el celular del hero sube lo justo para que entren los horarios", () => {
  expect(heroY(844)).toBe(449);
  expect(heroY(900)).toBe(449);
  expect(heroY(800)).toBe(427);
});

it("no toca ninguna otra pose ni el original", () => {
  const { at, ...rest } = fitPhone(MOBILE, 800).tracks.phone;
  const { at: original, ...others } = MOBILE.tracks.phone;
  expect({ ...at, 0: null }).toEqual({ ...original, 0: null });
  expect(rest).toEqual(others);
  expect(original[0]![1]).toBe(449);
});
