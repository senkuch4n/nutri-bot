import {
  PLAN_IMPORT_TEXT, atwaterBreakdown, computeItemMacros, energyShares, isKcalUnknown, measureItemGrams, planMealShapes, planShape, recipeItemMacros,
  type AtwaterMacros, type FoodMacros, type Macros, type PlanMealShape, type PlanShape, type PlanShapeMeal, type TemplateStatusKey, type Weekday,
} from "@nutri-bot/core";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { itemLabel } from "@/components/weekly-menu/labels";
import { toMealView } from "@/lib/meal-view";

// Lo que la lista y la plantilla abierta calculan igual.

type RawMeals = Parameters<typeof toMealView>[0];
type RawItem = RawMeals[number]["items"][number];
type RawRecipe = NonNullable<RawItem["recipe"]>;

/** Un ítem que se puede recalcular en el navegador al cambiarle la cantidad, con los mismos valores que usa el servidor. */
export interface TemplateItem extends MealItemView {
  basis?: { food: FoodMacros & { alcohol: number | null } } | { perPortion: Macros };
}
export interface TemplateMeal extends MealView {
  items: TemplateItem[];
}

/** Si algún ingrediente entra en la cuenta (alimento con gramos). "c.n." y el texto libre no suman: sin otra cosa no se sabe. */
const isCounted = (recipe: RawRecipe) => recipe.ingredients.some((i) => i.food !== null && !i.noQuantity && Number(i.grams) > 0);

function basisOf(raw: RawItem, item: MealItemView): TemplateItem["basis"] {
  if (raw.recipe) {
    // Con una porción, los macros del ítem son los de la porción.
    const perPortion = toMealView([{ id: "", name: "", items: [{ ...raw, portions: 1 }] }])[0]!.items[0]!.macros;
    return perPortion ? { perPortion } : undefined;
  }
  if (!raw.food || !item.measure) return undefined;
  const { kcalPer100, proteinPer100, carbsPer100, fatPer100, fiberPer100, alcoholPer100 } = raw.food;
  return {
    food: {
      kcalPer100: Number(kcalPer100), proteinPer100: Number(proteinPer100), carbsPer100: Number(carbsPer100), fatPer100: Number(fatPer100),
      fiberPer100: Number(fiberPer100 ?? 0), alcohol: alcoholPer100 === null ? null : Number(alcoholPer100),
    },
  };
}

/** Comidas de una plantilla. Una receta sin ningún ingrediente contado queda sin kcal, en vez de valer 0. */
export function templateMeals(meals: RawMeals): TemplateMeal[] {
  return toMealView(meals).map((meal, m) => ({
    ...meal,
    items: meal.items.map((item, i): TemplateItem => {
      const raw = meals[m]!.items[i]!;
      const unknown = isKcalUnknown(item.macros, item.recipe?.macrosIncomplete) || (raw.recipe && !isCounted(raw.recipe));
      if (unknown) return { ...item, macros: null };
      const basis = basisOf(raw, item);
      return basis ? { ...item, basis } : item;
    }),
  }));
}

/** Un cambio que se ve antes de que el servidor lo confirme. */
export type TemplateEdit = { kind: "quantity"; itemId: string; quantity: number } | { kind: "remove"; itemId: string };

function withQuantity(item: TemplateItem, quantity: number): TemplateItem {
  const { basis, recipe, measure } = item;
  if (recipe) {
    const macros = basis && "perPortion" in basis ? recipeItemMacros(basis.perPortion, quantity) : item.macros;
    return { ...item, recipe: { ...recipe, portions: quantity }, macros };
  }
  if (!measure) return item;
  const grams = measureItemGrams(quantity, measure.gramsPerUnit);
  const changed = { ...item, measure: { ...measure, qty: quantity }, quantityGrams: String(grams) };
  if (!basis || !("food" in basis)) return changed;
  const { food } = basis;
  const per100: AtwaterMacros = { protein: food.proteinPer100, carbs: food.carbsPer100, fat: food.fatPer100, alcohol: food.alcohol };
  return { ...changed, macros: computeItemMacros(food, grams), kcalBreakdown: atwaterBreakdown(per100, grams) };
}

/** Las comidas como van a quedar: la misma cuenta que hace el servidor. */
export function applyEdit(meals: readonly TemplateMeal[], edit: TemplateEdit): TemplateMeal[] {
  return meals.map((meal) => ({
    ...meal,
    items: edit.kind === "remove"
      ? meal.items.filter(({ id }) => id !== edit.itemId)
      : meal.items.map((item) => (item.id === edit.itemId ? withQuantity(item, edit.quantity) : item)),
  }));
}

const alcoholOf = (item: MealItemView) => item.kcalBreakdown?.parts.find(({ key }) => key === "alcohol")?.grams;

/** De qué macros sale la energía de un alimento. */
export const itemShares = (item: MealItemView) => energyShares(item.macros, alcoholOf(item) ?? 0);

const toShapeMeals = (meals: readonly MealView[]): PlanShapeMeal[] =>
  meals.map((meal) => ({
    ...meal,
    items: meal.items.map((item) => ({
      id: item.id, weekday: item.weekday, macros: item.macros, incomplete: item.recipe?.macrosIncomplete, text: itemLabel(item),
      alcohol: alcoholOf(item),
    })),
  }));

export const templateShape = (status: TemplateStatusKey, meals: readonly MealView[]): PlanShape => planShape({ status, meals: toShapeMeals(meals) });

/** Todas las comidas como quedan ese día, también si el día no está cargado. */
export const templateMealShapes = (meals: readonly MealView[], day: Weekday): PlanMealShape[] => planMealShapes(toShapeMeals(meals), day);

/** HU-020: "Importada de PDF · sin revisar / · revisada" (publicada: solo "Importada de PDF"). */
export function importedLabel({ origin, status, reviewedAt }: { origin: string; status: TemplateStatusKey; reviewedAt: Date | null }): string | null {
  if (origin !== "IMPORT") return null;
  if (status === "PUBLISHED") return PLAN_IMPORT_TEXT.importedPublished;
  return reviewedAt ? PLAN_IMPORT_TEXT.importedReviewed : PLAN_IMPORT_TEXT.importedUnreviewed;
}
