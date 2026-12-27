import { describe, expect, it } from "vitest";
import { applyEdit, templateMeals } from "./template-view";

const food = { id: "f", name: "Leche", kcalPer100: 43.7, proteinPer100: 3.21, carbsPer100: 4.63, fatPer100: 1.37, fiberPer100: 0.13, alcoholPer100: null };
const recipe = {
  id: "r", name: "Tarta", status: "PUBLISHED" as const, type: null, portionHousehold: null, yieldPortions: 3, sourceName: null, photo: null,
  ingredients: [{ label: null, grams: 317, noQuantity: false, food: { ...food, group: "LACTEOS" } }],
};
const raw = (qty: number, portions: number) => [{
  id: "d", name: "Desayuno",
  items: [
    { id: "m", foodId: "f", food, customLabel: null, notes: null, measureQty: qty, measureName: "taza", measurePlural: "tazas", measureGrams: 183.3, quantityGrams: Math.round(qty * 183.3 * 100) / 100 },
    { id: "r", foodId: null, food: null, customLabel: null, notes: null, quantityGrams: null, recipeId: "r", portions, recipe },
  ],
}];

describe("applyEdit", () => {
  it("cambiar una cantidad da lo mismo que después devuelve el servidor, sin diferencias de redondeo", () => {
    for (const qty of [0.25, 0.75, 1.5, 3.25, 20]) {
      expect(applyEdit(templateMeals(raw(1, 1)), { kind: "quantity", itemId: "m", quantity: qty })).toEqual(templateMeals(raw(qty, 1)));
    }
    for (const portions of [0.5, 2.5, 4]) {
      expect(applyEdit(templateMeals(raw(1, 1.5)), { kind: "quantity", itemId: "r", quantity: portions })).toEqual(templateMeals(raw(1, portions)));
    }
  });

  it("quitar saca solo ese alimento, y no toca lo que recibe", () => {
    const before = templateMeals(raw(1, 1));
    expect(applyEdit(before, { kind: "remove", itemId: "m" })[0]!.items.map((i) => i.id)).toEqual(["r"]);
    expect(before[0]!.items).toHaveLength(2);
  });

  it("un alimento que ya no está no cambia nada", () => {
    const before = templateMeals(raw(1, 1));
    expect(applyEdit(before, { kind: "quantity", itemId: "otro", quantity: 2 })).toEqual(before);
  });
});
