// Lo que comparten el lienzo y el PDF para las formas de «Comidas del plan».
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";
import { mealGroups, mealsPalette, pairs, weekColumns } from "./meals-layout";
import { SAMPLE_PLAN_INPUT } from "./sample-plan";

describe("mealsPalette", () => {
  it.each(["#1F7A4D", "#C4532D", "#B98518", "#FFE45C", "#FFFFFF", "#000000"])("%s: el texto se lee sobre la tarjeta y sobre el acento", (accent) => {
    const p = mealsPalette(accent);
    expect(contrastRatio(p.ink, p.tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.onAccent, accent)).toBeGreaterThanOrEqual(4.5 - 1.5);
  });
  it("un acento que ya se lee queda tal cual", () => {
    expect(mealsPalette("#1F7A4D").ink).toBe("#1F7A4D");
  });
});

describe("mealGroups", () => {
  it("semanal: primero las iguales todos los días, después las que cambian, con sus días cargados", () => {
    const groups = mealGroups(SAMPLE_PLAN_INPUT.meals);
    expect(groups.map((g) => g.meal.name)).toEqual(["Desayuno", "Colación", "Almuerzo", "Cena"]);
    expect(groups[1]!.hints).toEqual(["Todos los días", "Elegí una"]);
    expect(groups[2]!.days!.map((d) => d.label)).toEqual(["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"]);
    expect(weekColumns(groups)).toEqual(["MON", "TUE", "WED", "THU", "FRI"]);
  });
  it("no semanal: sin columnas de días ni «Todos los días»", () => {
    const groups = mealGroups(SAMPLE_PLAN_INPUT.meals.filter((m) => m.mode === "EVERY_DAY"));
    expect(weekColumns(groups)).toEqual([]);
    expect(groups[0]!.hints).toEqual([]);
  });
  it("una comida que cambia cada día y está vacía no se imprime", () => {
    expect(mealGroups([{ ...SAMPLE_PLAN_INPUT.meals[2]!, items: [] }])).toEqual([]);
  });
});

it("pairs arma filas de a dos", () => {
  expect(pairs([1, 2, 3])).toEqual([[1, 2], [3]]);
});
