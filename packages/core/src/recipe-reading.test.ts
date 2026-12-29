import { describe, expect, it } from "vitest";
import { portionLimits, portionSizeText, recipeSteps, scaledIngredientAmount, stepYieldPortions } from "./recipe-reading";

const ing = (grams: number | null, household: string | null = null, noQuantity = false) => ({ grams, household, noQuantity });

it("recipeSteps separa por renglón y saca la numeración, pero no los números del texto", () => {
  expect(recipeSteps("1. Mezclar.\n\n2) Hornear\r\n- Servir\n20 minutos de reposo")).toEqual(["Mezclar.", "Hornear", "Servir", "20 minutos de reposo"]);
  expect(recipeSteps(null)).toEqual([]);
});

describe("scaledIngredientAmount", () => {
  it("en la receta original muestra la medida y los gramos", () => {
    expect(scaledIngredientAmount(ing(300, "2 tazas"), 1)).toBe("2 tazas · 300 g");
  });
  it("para otras porciones multiplica los gramos y no repite una medida que ya no vale", () => {
    expect(scaledIngredientAmount(ing(300, "2 tazas"), 1.5)).toBe("450 g");
    expect(scaledIngredientAmount(ing(null, "1 pizca"), 1.5)).toBe("1 pizca × 1,5");
  });
  it("sin cantidad va a gusto, y sin dato no inventa nada", () => {
    expect(scaledIngredientAmount(ing(null, null, true), 2)).toBe("a gusto");
    expect(scaledIngredientAmount(ing(null), 2)).toBe("");
  });
});

describe("portionLimits", () => {
  it("va de 1 a 100 porciones", () => {
    expect(portionLimits(4)).toEqual({ min: 1, max: 100 });
    expect(portionLimits(null)).toEqual({ min: 1, max: 100 });
  });
  it("siempre incluye lo que rinde la receta", () => {
    expect(portionLimits(999)).toEqual({ min: 1, max: 999 });
    expect(portionLimits(0.5)).toEqual({ min: 0.5, max: 100 });
  });
});

describe("stepYieldPortions", () => {
  it.each([0.5, 1, 2.5, 100, 101, 999])("con un rinde de %s, bajar hasta el mínimo y volver a subir pasa por lo que rinde", (yields) => {
    const { min, max } = portionLimits(yields);
    const walk = (from: number, direction: 1 | -1, end: number) => {
      const seen = [from];
      while (seen.at(-1) !== end && seen.length < 2000) seen.push(stepYieldPortions(seen.at(-1)!, direction, yields));
      return seen;
    };
    const down = walk(yields, -1, min);
    const up = walk(min, 1, max);
    const back = walk(max, -1, min);
    expect([down.at(-1), up.at(-1), back.at(-1)]).toEqual([min, max, min]);
    expect(up).toContain(yields);
    expect(back).toContain(yields);
    for (const n of [...down, ...up, ...back]) expect(n >= min && n <= max).toBe(true);
    expect([stepYieldPortions(min, -1, yields), stepYieldPortions(max, 1, yields)]).toEqual([min, max]);
  });
  it("va de a una porción y se detiene en lo que rinde solo si lo cruza", () => {
    expect(stepYieldPortions(4, 1, 4)).toBe(5);
    expect(stepYieldPortions(4, -1, 4)).toBe(3);
    expect([stepYieldPortions(1, 1, 2.5), stepYieldPortions(2, 1, 2.5), stepYieldPortions(3, -1, 2.5)]).toEqual([2, 2.5, 2.5]);
  });
});

describe("portionSizeText", () => {
  it("dice cuánto es una porción", () => {
    expect(portionSizeText("5 albóndigas")).toBe("5 albóndigas por porción");
    expect(portionSizeText(" 1 plato ")).toBe("1 plato por porción");
  });
  it("si la medida ya es la porción no lo repite: usa la aclaración, o queda como está", () => {
    expect(portionSizeText("1 porción (1/6 de tarta)")).toBe("1/6 de tarta por porción");
    expect(portionSizeText("Porción (½ taza)")).toBe("½ taza por porción");
    expect(portionSizeText("1 porción")).toBe("1 porción");
    expect(portionSizeText("1 porción (grande)")).toBe("1 porción (grande)");
    expect(portionSizeText("1 porción (1/2 porción de plato)")).toBe("1 porción (1/2 porción de plato)");
  });
  it.each(["2 porciones", "2 porciones (grandes)", "1,5 porciones", "½ porción", "1½ porciones", "1/2 porción", "1 1/2 porciones"])(
    "una cantidad de porciones queda como está: %s",
    (household) => expect(portionSizeText(household)).toBe(household),
  );
  it("sin medida no hay nada que decir", () => {
    expect([portionSizeText(null), portionSizeText("  ")]).toEqual([null, null]);
  });
});
