// HU-032a: textos de ítems compartidos por el PDF legacy y el de diseños (mismas cadenas que antes).
import { describe, expect, it } from "vitest";
import type { MealItemView } from "@/components/meals-editor";
import { planItemLabel, planItemQuantityText, planRecipeDetailText } from "./plan-pdf-text";

const base: MealItemView = {
  id: "i1", foodId: "f1", foodName: "Avena", customLabel: null, quantityGrams: "40", notes: null,
  macros: null, kcalBreakdown: null, weekday: null,
};

describe("plan-pdf-text", () => {
  it("alimento con gramos", () => {
    expect(planItemLabel(base)).toBe("Avena");
    expect(planItemQuantityText(base)).toBe("40 g");
  });
  it("medida casera con gramos", () => {
    const item = { ...base, foodName: "Leche", quantityGrams: "270", measure: { qty: 1.5, name: "taza", plural: "tazas", gramsPerUnit: 180 } };
    expect(planItemQuantityText(item)).toBe("1½ tazas (270 g)");
  });
  it("sin gramos y descripción libre", () => {
    const item = { ...base, foodId: null, foodName: null, customLabel: "Fruta de estación", quantityGrams: null };
    expect(planItemLabel(item)).toBe("Fruta de estación");
    expect(planItemQuantityText(item)).toBe("");
    expect(planItemLabel({ ...item, customLabel: null })).toBe("—");
  });
  it("receta: porción y fuente", () => {
    const recipe = {
      id: "r1", name: "Budín de avena", status: "PUBLISHED", type: null, portions: 1, portionHousehold: "1 rebanada",
      photoId: null, sourceName: "Recetario propio", macrosIncomplete: false,
    } as never;
    expect(planRecipeDetailText(recipe)).toBe("1 porción (1 rebanada) · Fuente: Recetario propio");
    expect(planRecipeDetailText({ ...(recipe as object), sourceName: null } as never)).toBe("1 porción (1 rebanada)");
  });
});
