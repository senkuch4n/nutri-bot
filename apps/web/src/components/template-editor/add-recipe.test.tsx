import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import type { RecipeCardView } from "@/lib/recipe-view";

const recipes = vi.hoisted(() => ({ value: { status: "ready", cards: [], retry: () => {} } as unknown }));
vi.mock("@/components/recipe-picker/use-picker-recipes", () => ({ usePickerRecipes: () => recipes.value }));
vi.mock("@/components/recipe-picker/use-recipe-item-actions", () => ({ useRecipeItemActions: () => ({ add: vi.fn() }) }));
vi.mock("@/app/(panel)/recipe-picker-actions", () => ({ getRecipePreviewAction: vi.fn() }));

import { AddRecipe } from "./add-recipe";
import { MenuOwnerContext, type MenuOwner } from "./menu-owner";

const card = (id: string, name: string, moments: string[]) =>
  ({ id, name, type: null, moments, tags: [], portionHousehold: "1 plato", perPortion: { kcal: 312, protein: 1, carbs: 1, fat: 1 }, macrosIncomplete: false, photoId: null, photoUrl: null, searchText: name.toLowerCase() }) as unknown as RecipeCardView;
const item = (recipeId: string, weekday: string | null) => ({ weekday, recipe: { id: recipeId } });
const meal = (mode: string, items: unknown[] = []) => ({ id: "m1", name: "Almuerzo", mode, items }) as unknown as TemplateMeal;
const render = (m: TemplateMeal, day: "MON" | null = null) =>
  renderToStaticMarkup(<MenuOwnerContext.Provider value={{ kind: "template", id: "t1" } as MenuOwner}><AddRecipe meal={m} day={day} hidden={false} /></MenuOwnerContext.Provider>);

describe("AddRecipe", () => {
  beforeEach(() => {
    recipes.value = { status: "ready", cards: [card("r1", "Budín", ["SNACK"]), card("r2", "Tarta", ["LUNCH"])], retry: () => {} };
  });

  it("primero las de esa comida, y cada una se suma con su botón", () => {
    const html = render(meal("EVERY_DAY"));
    expect(html.indexOf("Para esta comida")).toBeLessThan(html.indexOf("Tarta"));
    expect(html.indexOf("Tarta")).toBeLessThan(html.indexOf("Otras recetas"));
    expect(html.indexOf("Otras recetas")).toBeLessThan(html.indexOf("Budín"));
    expect(html).toContain('aria-label="Agregar Tarta a almuerzo"');
    expect(html).toContain("312 kcal");
  });

  it("la que ya está en la comida queda marcada", () => {
    const html = render(meal("EVERY_DAY", [item("r2", null)]));
    expect(html).toContain('aria-label="Tarta, ya agregada"');
    expect(html).not.toContain('aria-label="Budín, ya agregada"');
  });

  it("si la comida cambia cada día se eligen los días, y cuenta solo el que se edita", () => {
    expect(render(meal("EVERY_DAY"), "MON")).not.toContain('aria-label="Martes"');
    const html = render(meal("PER_DAY", [item("r2", "TUE")]), "MON");
    expect(html).toContain('aria-label="Martes"');
    expect(html).not.toContain("ya agregada");
    expect(render(meal("PER_DAY", [item("r2", "MON")]), "MON")).toContain('aria-label="Tarta, ya agregada"');
  });

  it("sin recetas lleva a crearlas, y si no cargan se puede reintentar", () => {
    recipes.value = { status: "ready", cards: [], retry: () => {} };
    expect(render(meal("EVERY_DAY"))).toContain('href="/recetas"');
    recipes.value = { status: "error", cards: null, retry: () => {} };
    expect(render(meal("EVERY_DAY"))).toContain("Reintentar");
  });
});
