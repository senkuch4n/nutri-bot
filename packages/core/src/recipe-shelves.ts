import { RECIPE_MOMENT_LABELS, type RecipeMomentKey } from "./recipes";

/** Cómo se ordena la biblioteca de recetas: en estantes por momento del día. */

interface Shelvable {
  id: string;
  moments: readonly RecipeMomentKey[];
}

export interface RecipeShelf<T> {
  key: string;
  title: string;
  recipes: T[];
}

/** Almuerzo y cena comparten casi todas las recetas: con "Todas" son un solo estante, igual que merienda y colación. */
const ALL_DAY: readonly { key: string; title: string; moments: readonly RecipeMomentKey[] }[] = [
  { key: "BREAKFAST", title: "Desayuno", moments: ["BREAKFAST"] },
  { key: "MEALS", title: "Almuerzo y cena", moments: ["LUNCH", "DINNER"] },
  { key: "SNACKS", title: "Merienda y colación", moments: ["AFTERNOON_SNACK", "SNACK"] },
];

/** Estantes con recetas, en el orden del día. Cada receta está una sola vez y conserva el orden en que llega. */
export function recipeShelves<T extends Shelvable>(recipes: readonly T[], moment: RecipeMomentKey | null): RecipeShelf<T>[] {
  const layout = moment ? [{ key: moment, title: RECIPE_MOMENT_LABELS[moment], moments: [moment] }] : ALL_DAY;
  const shelves: RecipeShelf<T>[] = layout.map(({ key, title }) => ({ key, title, recipes: [] }));
  const loose: RecipeShelf<T> = { key: "NONE", title: "Sin momento", recipes: [] };
  for (const r of recipes) {
    const at = layout.findIndex((shelf) => shelf.moments.some((m) => r.moments.includes(m)));
    const shelf = shelves[at] ?? (moment ? null : loose);
    shelf?.recipes.push(r);
  }
  return [...shelves, loose].filter((s) => s.recipes.length > 0);
}
