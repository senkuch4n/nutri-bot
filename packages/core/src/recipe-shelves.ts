import { RECIPE_MOMENT_LABELS, type RecipeMomentKey } from "./recipes";

/** Cómo se ordena la biblioteca de recetas: una destacada y el resto en estantes por momento del día. */

interface Shelvable {
  id: string;
  name: string;
  moments: readonly RecipeMomentKey[];
  /** null = falta cuánto rinde. */
  perPortion: { protein: number } | null;
}

export interface RecipeShelf<T> {
  key: string;
  title: string;
  recipes: T[];
}

const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

/** La de más proteína por porción. Los empates van por nombre y después por id: no depende del orden de la lista. */
export function featuredRecipe<T extends Shelvable>(recipes: readonly T[]): T | null {
  const protein = (r: T) => r.perPortion?.protein ?? -1;
  const ahead = (a: T, b: T) => protein(b) - protein(a) || collator.compare(a.name, b.name) || (a.id < b.id ? -1 : 1);
  return recipes.reduce<T | null>((best, r) => (best === null || ahead(r, best) < 0 ? r : best), null);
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
