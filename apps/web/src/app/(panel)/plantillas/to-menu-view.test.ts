import { describe, expect, it } from "vitest";
import { templateMeals, templateShape } from "./template-view";
import { toMenuView } from "./to-menu-view";

const food = (name: string, kcal: number) => ({ id: name, name, kcalPer100: kcal, proteinPer100: 1, carbsPer100: 1, fatPer100: 1, fiberPer100: 0, alcoholPer100: null });
let uid = 0;
const NO_MEASURE = { measureQty: null, measureName: null, measurePlural: null, measureGrams: null };
const item = (extra: Record<string, unknown> = {}) => ({
  id: `i${++uid}`, foodId: null, food: null, customLabel: null, quantityGrams: null, notes: null, weekday: null, portions: null, recipe: null, ...NO_MEASURE, ...extra,
});
const of = (name: string, kcal: number, grams: number, extra: Record<string, unknown> = {}) =>
  item({ foodId: name, food: food(name, kcal), quantityGrams: grams, ...extra });
const recipe = (ingredients: unknown[]) => ({
  id: "r", name: "Tarta de acelga", status: "PUBLISHED", type: null, portionHousehold: "1 plato", yieldPortions: 2, sourceName: null, photo: null, ingredients,
});
const meal = (name: string, items: unknown[], extra: Record<string, unknown> = {}) => ({ id: name, name, mode: "EVERY_DAY", isOptions: false, items, ...extra });
const template = (meals: unknown[], extra: Record<string, unknown> = {}) =>
  ({
    id: "t", title: "Descenso", notes: null, status: "PUBLISHED", origin: "MANUAL", reviewedAt: null, updatedAt: new Date(0), importHints: null, sections: [], meals, ...extra,
  }) as unknown as Parameters<typeof toMenuView>[0];

describe("toMenuView", () => {
  it("cada alimento con su nota, su medida casera y sus gramos; una receta, con sus porciones", () => {
    const view = toMenuView(template([
      meal("Desayuno", [
        of("Leche", 40, 200, { measureQty: 1, measureName: "taza", measurePlural: "tazas", measureGrams: 200 }),
        of("Pan", 250, 62.5, { notes: "Tostado" }),
        item({ customLabel: "Mate cocido" }),
        item({ recipeId: "r", portions: 1.5, recipe: recipe([{ label: null, grams: 100, noQuantity: false, food: { ...food("Acelga", 20), group: "VERDURAS" } }]) }),
      ]),
    ]));
    expect(view.meals[0]!.servings[0]!.foods.map(({ name, note, amount, grams }) => ({ name, note, amount, grams }))).toEqual([
      { name: "Leche", note: null, amount: "1 taza", grams: "200 g" },
      { name: "Pan", note: "Tostado", amount: null, grams: "62,5 g" },
      { name: "Mate cocido", note: null, amount: null, grams: null },
      { name: "Tarta de acelga", note: "1 porción = 1 plato", amount: "1½ porciones", grams: null },
    ]);
  });

  it("las kcal son las de la plantilla abierta: total, comida y día", () => {
    const meals = [
      meal("Desayuno", [of("Leche", 43.7, 210)]),
      meal("Almuerzo", [of("Arroz", 125.8, 133, { weekday: "MON" }), of("Fideos", 147.7, 95, { weekday: "WED" })], { mode: "PER_DAY" }),
    ];
    const view = toMenuView(template(meals));
    const shape = templateShape("PUBLISHED", templateMeals(meals as never));
    expect(view.shape.kcal).toBe(shape.kcal);
    expect(view.days!.map((d) => d.kcal)).toEqual(shape.days.map((d) => d.kcal));
    expect(view.meals[1]!.servings).toHaveLength(7);
    expect(view.meals[1]!.servings[0]!.kcal).toBe(shape.days[0]!.meals[1]!.kcal);
    expect(view.meals[1]!.servings[1]).toEqual({ kcal: null, partial: false, foods: [] });
    expect(view.meals[0]!.servings).toHaveLength(1);
  });

  it("lo que no se sabe queda en null, nunca en 0", () => {
    const view = toMenuView(template([
      meal("Almuerzo", [item({ recipeId: "r", portions: 1, recipe: recipe([{ label: "Sal", grams: null, noQuantity: true, food: null }]) })]),
      meal("Cena", [item({ customLabel: "Ensalada" })]),
    ]));
    expect(view.shape).toMatchObject({ kcal: null, missing: "QUANTITIES" });
    expect(view.meals.map((m) => m.servings[0]!.kcal)).toEqual([null, null]);
    expect(view.days).toBeNull();
  });

  it("abre en el primer día cargado, y trae los textos y cuántos avisos quedan", () => {
    const view = toMenuView(template([meal("Cena", [of("Arroz", 100, 100, { weekday: "THU" })], { mode: "PER_DAY" })], {
      status: "DRAFT", origin: "IMPORT", sections: [{ id: "s", title: "Consejos", body: "a\nb" }],
      importHints: [{ id: "h", kind: "BREAKFAST_SNACK_SAME_CONTENT" }, { id: "u", kind: "UNPLACED", text: "x", page: 1 }, { roto: true }],
    }));
    expect(view).toMatchObject({ firstDay: "THU", draft: true, imported: true, notices: 2, texts: [{ id: "s", title: "Consejos", body: "a\nb" }] });
  });

  it("se busca por nombre, notas, comidas y alimentos", () => {
    const { searchText } = toMenuView(template([meal("Cena", [of("Puré de zapallo", 30, 100)])], { notes: "Celiaquía" }));
    expect(searchText).toBe("descenso celiaquia cena pure de zapallo");
  });
});

describe("S1: medidas y lo que no se sabe", () => {
  it("fracciones y plurales de medidas y porciones", () => {
    const cups = (qty: string, grams: number) => of("Arroz", 100, grams, { measureQty: qty, measureName: "taza", measurePlural: "tazas", measureGrams: "180" });
    const pie = (portions: string) => item({ recipeId: "r", portions, recipe: recipe([{ label: null, grams: 100, noQuantity: false, food: { ...food("Acelga", 20), group: "VERDURAS" } }]) });
    const { foods } = toMenuView(template([meal("Cena", [cups("0.5", 90), cups("1.5", 270), pie("0.5"), pie("2.5")])])).meals[0]!.servings[0]!;
    expect(foods.map(({ amount }) => amount)).toEqual(["½ taza", "1½ tazas", "½ porción", "2½ porciones"]);
  });

  it("una receta solo con «c.n.» o un alimento sin gramos no valen 0; el agua sí", () => {
    const view = toMenuView(template([
      meal("Receta", [item({ recipeId: "r", portions: 1, recipe: recipe([{ label: null, grams: null, noQuantity: true, food: { ...food("Sal", 0), group: "OTROS" } }]) })]),
      meal("Sin gramos", [item({ foodId: "Pan", food: food("Pan", 250) })]),
      meal("Agua", [of("Agua", 0, 200)]),
    ]));
    expect(view.meals.map((m) => m.servings[0]!.kcal)).toEqual([null, null, 0]);
    expect(view.shape).toMatchObject({ kcal: 0, partial: true });
  });
});
