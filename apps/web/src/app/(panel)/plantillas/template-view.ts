import { PLAN_IMPORT_TEXT, isKcalUnknown, planShape, type PlanShape, type TemplateStatusKey } from "@nutri-bot/core";
import type { MealView } from "@/components/meals-editor";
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

export function templateShape(status: TemplateStatusKey, meals: readonly MealView[]): PlanShape {
  return planShape({
    status,
    meals: meals.map((meal) => ({
      ...meal,
      items: meal.items.map(({ id, weekday, macros, recipe }) => ({ id, weekday, macros, incomplete: recipe?.macrosIncomplete })),
    })),
  });
}

/** HU-020: "Importada de PDF · sin revisar / · revisada" (publicada: solo "Importada de PDF"). */
export function importedLabel({ origin, status, reviewedAt }: { origin: string; status: TemplateStatusKey; reviewedAt: Date | null }): string | null {
  if (origin !== "IMPORT") return null;
  if (status === "PUBLISHED") return PLAN_IMPORT_TEXT.importedPublished;
  return reviewedAt ? PLAN_IMPORT_TEXT.importedReviewed : PLAN_IMPORT_TEXT.importedUnreviewed;
}
