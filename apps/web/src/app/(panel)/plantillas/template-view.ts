import {
  PLAN_IMPORT_TEXT, isKcalUnknown, planMealShapes, planShape, type PlanMealShape, type PlanShape, type PlanShapeMeal, type TemplateStatusKey,
  type Weekday,
} from "@nutri-bot/core";
import type { MealView } from "@/components/meals-editor";
import { itemLabel } from "@/components/weekly-menu/labels";
import { toMealView } from "@/lib/meal-view";

// Lo que la lista y la plantilla abierta calculan igual.

type RawMeals = Parameters<typeof toMealView>[0];
type RawRecipe = NonNullable<RawMeals[number]["items"][number]["recipe"]>;

/** Si algún ingrediente entra en la cuenta (alimento con gramos). "c.n." y el texto libre no suman: sin otra cosa no se sabe. */
const isCounted = (recipe: RawRecipe) => recipe.ingredients.some((i) => i.food !== null && !i.noQuantity && Number(i.grams) > 0);

/** Comidas de una plantilla. Una receta sin ningún ingrediente contado queda sin kcal, en vez de valer 0. */
export function templateMeals(meals: RawMeals): MealView[] {
  return toMealView(meals).map((meal, m) => ({
    ...meal,
    items: meal.items.map((item, i) => {
      const recipe = meals[m]!.items[i]!.recipe;
      const unknown = isKcalUnknown(item.macros, item.recipe?.macrosIncomplete) || (recipe && !isCounted(recipe));
      return unknown ? { ...item, macros: null } : item;
    }),
  }));
}

const toShapeMeals = (meals: readonly MealView[]): PlanShapeMeal[] =>
  meals.map((meal) => ({
    ...meal,
    items: meal.items.map((item) => ({
      id: item.id, weekday: item.weekday, macros: item.macros, incomplete: item.recipe?.macrosIncomplete, text: itemLabel(item),
      alcohol: item.kcalBreakdown?.parts.find((part) => part.key === "alcohol")?.grams,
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
