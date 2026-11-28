// HU-032a (SDD 7.2): textos de los ítems del PDF del plan, compartidos por el PDF legacy (plan-pdf.tsx)
// y el renderer de diseños, para que los dos digan exactamente lo mismo (escenario "El diseño no altera
// los datos"). Pura: sin react-pdf ni base.
import { measureWithGramsText, recipePortionText } from "@nutri-bot/core";
import type { MealItemView } from "@/components/meals-editor";
import type { RecipeItemView } from "@/components/recipe-picker/types";

/** Nombre del ítem: alimento, descripción libre o "—". */
export function planItemLabel(item: MealItemView): string {
  return item.foodName ?? item.customLabel ?? "—";
}

/** Cantidad: medida casera con gramos ("1½ tazas (270 g)"), "<g> g" o "" (sin gramos). */
export function planItemQuantityText(item: MealItemView): string {
  if (item.measure) return measureWithGramsText(item.measure.qty, item.measure, Number(item.quantityGrams));
  return item.quantityGrams ? `${item.quantityGrams} g` : "";
}

/** Detalle de una receta: "porción · Fuente: X" (sin fuente, solo la porción). */
export function planRecipeDetailText(recipe: RecipeItemView): string {
  return [recipePortionText(recipe.portions, recipe.portionHousehold), recipe.sourceName ? `Fuente: ${recipe.sourceName}` : null]
    .filter(Boolean)
    .join(" · ");
}
