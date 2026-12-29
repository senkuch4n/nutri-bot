import type { RecipeStatusKey } from "@nutri-bot/core";

export type RecipeTab = "publicadas" | "revisar" | "archivadas";

const TAB: Record<RecipeStatusKey, RecipeTab> = { PUBLISHED: "publicadas", DRAFT: "revisar", ARCHIVED: "archivadas" };

/** Lista de recetas en un estado, con una elegida si se vuelve de editarla. */
export function recipesHref(tab: RecipeTab, id?: string): string {
  const query = [tab === "publicadas" ? "" : `estado=${tab}`, id ? `receta=${encodeURIComponent(id)}` : ""].filter(Boolean).join("&");
  return query ? `/recetas?${query}` : "/recetas";
}

export function recipesHrefFor(recipe: { id: string; status: RecipeStatusKey } | null): string {
  return recipe ? recipesHref(TAB[recipe.status], recipe.id) : "/recetas";
}
