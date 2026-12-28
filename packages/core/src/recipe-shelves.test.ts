import { describe, expect, it } from "vitest";
import { recipeShelves } from "./recipe-shelves";
import { RECIPE_MOMENTS, type RecipeMomentKey } from "./recipes";

const recipe = (id: string, moments: RecipeMomentKey[]) => ({ id, moments });
const outline = (shelves: ReturnType<typeof recipeShelves<ReturnType<typeof recipe>>>) => shelves.map((s) => [s.title, s.recipes.map((r) => r.id)]);

describe("recipeShelves", () => {
  it("sin un momento elegido muestra cada receta una sola vez, en el primer estante que le toca", () => {
    const shelves = recipeShelves(
      [recipe("cena", ["DINNER"]), recipe("pan", ["AFTERNOON_SNACK", "BREAKFAST"]), recipe("guiso", ["LUNCH", "DINNER"]), recipe("barrita", ["SNACK"]), recipe("nada", [])],
      null,
    );
    expect(outline(shelves)).toEqual([
      ["Desayuno", ["pan"]],
      ["Almuerzo y cena", ["cena", "guiso"]],
      ["Merienda y colación", ["barrita"]],
      ["Sin momento", ["nada"]],
    ]);
  });

  it("no deja estantes vacíos", () => {
    expect(outline(recipeShelves([recipe("a", ["SNACK"])], null))).toEqual([["Merienda y colación", ["a"]]]);
    expect(recipeShelves([], null)).toEqual([]);
    expect(recipeShelves([], "LUNCH")).toEqual([]);
  });

  it("con un momento elegido es un solo estante con su nombre y las recetas de ese momento", () => {
    expect(outline(recipeShelves([recipe("pan", ["BREAKFAST", "AFTERNOON_SNACK"]), recipe("a", ["LUNCH"])], "AFTERNOON_SNACK"))).toEqual([["Merienda", ["pan"]]]);
  });
});

describe("con las 32 combinaciones de momentos", () => {
  const all = Array.from({ length: 2 ** RECIPE_MOMENTS.length }, (_, bits) =>
    recipe(`r${bits}`, RECIPE_MOMENTS.filter((_, i) => bits & (1 << i))),
  );
  const ids = (shelves: { recipes: { id: string }[] }[]) => shelves.flatMap((s) => s.recipes.map((r) => r.id)).sort();

  it("con Todas, cada receta está exactamente una vez", () => {
    expect(all).toHaveLength(32);
    expect(ids(recipeShelves(all, null))).toEqual(all.map((r) => r.id).sort());
  });
  it("con cada momento están justo las suyas, una vez", () => {
    for (const moment of RECIPE_MOMENTS) {
      expect(ids(recipeShelves(all, moment))).toEqual(all.filter((r) => r.moments.includes(moment)).map((r) => r.id).sort());
    }
  });
});
