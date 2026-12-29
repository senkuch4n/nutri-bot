import { describe, expect, it } from "vitest";
import { barHeight, energyShares } from "./energy-bars";

const macros = (protein: number, carbs: number, fat: number) => ({ kcal: 0, protein, carbs, fat, fiber: 0 });

describe("energyShares", () => {
  it("reparte el 100 % de la energía entre los tres macros", () => {
    expect(energyShares(macros(25, 25, 0))).toEqual({ protein: 50, carbs: 50, fat: 0 });
    const { protein, carbs, fat } = energyShares(macros(38, 25.6, 10.6));
    expect(protein + carbs + fat).toBeCloseTo(100);
  });
  it("sin macros no aporta nada", () => {
    expect(energyShares(macros(0, 0, 0))).toEqual({ protein: 0, carbs: 0, fat: 0 });
  });
});

describe("barHeight", () => {
  it("usa una escala fija: el riel lleno es el 75 % de la energía", () => {
    expect(barHeight(75)).toBe(100);
    expect(barHeight(37.5)).toBeCloseTo(50);
    expect(barHeight(15)).toBeCloseTo(20);
    expect(barHeight(90)).toBe(100);
    expect(barHeight(100)).toBe(100);
  });
  it("lo muy chico se ve, sin igualar partes claramente distintas, y cero es cero", () => {
    expect(barHeight(0)).toBe(0);
    expect(barHeight(0.5)).toBeGreaterThan(0);
    // En el riel del panel (unos 290 px) y en el de una tarjeta (88 px) la diferencia se tiene que ver.
    for (const [small, large] of [[2, 6], [5, 8], [7, 10]] as const) {
      const gap = barHeight(large) - barHeight(small);
      expect(gap * 2.9).toBeGreaterThan(5);
      expect(gap * 0.88).toBeGreaterThan(2);
    }
  });
});
