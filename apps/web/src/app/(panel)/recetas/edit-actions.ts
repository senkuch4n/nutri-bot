"use server";

import { listMeasuresForPicker, recipesForTenant, type RecipeCatalogFood, type RecipeDetail } from "@nutri-bot/db/domain";
import type { FoodMeasureView } from "@/components/food-measures/types";
import { errorCode } from "@/lib/error-code";
import { requireTenantContext } from "@/lib/tenant-context";

export interface RecipeToEdit {
  recipe: RecipeDetail;
  foods: RecipeCatalogFood[];
  measures: Record<string, FoodMeasureView[]>;
  usage: { plans: number; templates: number };
}

/** Lo que necesita el modal de «Editar». null si no hay sesión, la receta no es del consultorio o es un borrador (esos se revisan aparte). */
export async function loadRecipeAction(id: string): Promise<RecipeToEdit | null> {
  const access = await requireTenantContext("read").catch(() => null);
  if (!access || typeof id !== "string") return null;
  try {
    const recipes = recipesForTenant(access.tenantId);
    const recipe = await recipes.get(id);
    if (!recipe || recipe.status === "DRAFT") return null;
    const foodIds = recipe.ingredients.flatMap((i) => (i.food ? [i.food.id] : []));
    const [foods, measures, usage] = await Promise.all([recipes.foods(foodIds), listMeasuresForPicker(access), recipes.usage(id)]);
    return { recipe, foods, measures, usage };
  } catch (err) {
    console.error("loadRecipeAction: no se pudo leer la receta", errorCode(err));
    return null;
  }
}
