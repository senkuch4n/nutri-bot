import { describe, expect, it, vi } from "vitest";
import { computeRecipeMacros, type FoodGroupKey } from "@nutri-bot/core";
import type { RecipeCatalogFood } from "@nutri-bot/db/domain";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("./actions", () => ({}));

import { liveFacts } from "./recipe-composer-panel";
import type { Row } from "./recipe-form";

const food = (id: string, name: string, kcal: number): RecipeCatalogFood => ({
  id, name, group: "LEGUMBRES", source: "SARA2", active: true, kcalPer100: kcal, proteinPer100: 9, carbsPer100: 12, fatPer100: 1, fiberPer100: 8,
});
const catalog = new Map([food("l", "Lentejas, hervidas", 88), food("p", "Pollo, pechuga sin piel, crudo", 113), food("x", "Leche parcialmente descremada fluida, sin fortificación", 45)].map((f) => [f.id, f]));
const row = (foodId: string | null, grams = "", more: Partial<Row> = {}): Row => ({
  key: `${foodId}${grams}`, foodId, label: foodId ? "" : "Sal", grams, noQuantity: false, household: "", rawText: null, showLabel: false, dismissed: false, ...more,
});
const facts = (rows: Row[], yields: number | null = null) =>
  liveFacts({
    rows,
    catalog,
    macros: computeRecipeMacros(
      rows.map((r) => {
        const f = r.foodId ? catalog.get(r.foodId)! : null;
        return { label: null, grams: r.grams ? Number(r.grams) : null, noQuantity: r.noQuantity, food: f && { ...f, group: f.group as FoodGroupKey } };
      }),
      yields,
    ),
  });

describe("lo que cuenta el panel mientras se arma la receta", () => {
  it("sin gramos todavía, el último alimento cada 100 g", () => {
    expect(facts([row("l"), row("p")])).toMatchObject({ macros: { kcal: 113 }, caption: "kcal en 100 g de pechuga de pollo", guess: true });
  });

  it("si el nombre no entra, no lo dice", () => {
    expect(facts([row("x")]).caption).toBe("kcal en 100 g");
  });

  it("con gramos, la receta entera, y con lo que rinde, una porción", () => {
    expect(facts([row("l", "500")])).toMatchObject({ macros: { kcal: 440 }, caption: "kcal en toda la receta", guess: false });
    expect(facts([row("l", "500")], 4)).toMatchObject({ macros: { kcal: 110 }, caption: "kcal por porción", guess: false });
  });

  it("con algo que no suma no inventa nada", () => {
    for (const rows of [[row(null)], [row("l", "", { noQuantity: true })]]) expect(facts(rows, 4)).toMatchObject({ macros: { kcal: 0 }, caption: "kcal por ahora", guess: true });
  });
});
