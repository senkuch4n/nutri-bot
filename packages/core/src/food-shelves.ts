import { energySource, sortFoodsBy, type FoodSortKey } from "./food-browse";
import { FOOD_GROUP_VALUES, type FoodGroupKey } from "./food-groups";
import { foodSearchText, searchFoods, type SearchableFood } from "./food-search";
import type { AtwaterMacros, AtwaterPartKey } from "./nutrition";

/** La despensa: los grupos de alimentos en estantes, según dónde se guardan, y lo que se lista al entrar a uno o al buscar. */

interface Grouped {
  group: string;
}

export interface FoodSection<T> {
  group: string;
  foods: T[];
}
export interface FoodShelf<T> {
  title: string;
  /** `weight`: el ancho que le toca en el estante. Con la raíz, el más grande no se lleva todo el lugar. */
  groups: (FoodSection<T> & { weight: number })[];
}

const SHELVES: readonly { title: string; groups: readonly FoodGroupKey[] }[] = [
  { title: "Frescos", groups: ["VERDURAS", "FRUTAS", "CARNES", "PESCADOS_Y_MARISCOS", "HUEVOS"] },
  { title: "Heladera", groups: ["LECHE_Y_POSTRES", "QUESOS", "YOGURES", "POSTRES_Y_HELADOS", "GRASAS"] },
  { title: "Alacena", groups: ["LEGUMBRES_CEREALES", "FRUTAS_SECAS_Y_SEMILLAS", "ACEITES", "ADEREZOS", "CALDOS_Y_SOPAS", "SALES"] },
  { title: "Dulces y comidas al paso", groups: ["GOLOSINAS_Y_CHOCOLATES", "COMIDAS_RAPIDAS", "AZUCARES_MERMELADAS_Y_DULCES", "SNACKS_SALADOS"] },
  {
    title: "Bebidas",
    groups: ["BEBIDAS_ALCOHOLICAS_Y_ENERGIZANTES", "BEBIDAS_CON_AZUCAR", "BEBIDAS_SIN_AZUCAR", "BEBIDAS_DE_FRUTAS", "INFUSIONES"],
  },
];
const PLACED: ReadonlySet<string> = new Set(SHELVES.flatMap((s) => s.groups));
/** Lo que no tiene estante, también un grupo que todavía no existe: se ve igual. */
const LOOSE = "Otros";

/** Los alimentos por grupo. `match`: primero el grupo del mejor resultado (el orden en que llegan). `table`: el orden de SARA 2. */
export function foodSections<T extends Grouped>(foods: readonly T[], order: "match" | "table"): FoodSection<T>[] {
  const byGroup = new Map<string, T[]>();
  for (const food of foods) {
    const mine = byGroup.get(food.group);
    if (mine) mine.push(food);
    else byGroup.set(food.group, [food]);
  }
  const sections = [...byGroup].map(([group, mine]) => ({ group, foods: mine }));
  if (order === "match") return sections;
  const place = ({ group }: Grouped) => {
    const at = (FOOD_GROUP_VALUES as readonly string[]).indexOf(group);
    return at < 0 ? FOOD_GROUP_VALUES.length : at;
  };
  return sections.sort((a, b) => place(a) - place(b));
}

/** Los estantes que tienen algo. Todos los grupos que llegan están en alguno. */
export function foodShelves<T extends Grouped>(foods: readonly T[]): FoodShelf<T>[] {
  const sections = foodSections(foods, "table").map((s) => ({ ...s, weight: Math.sqrt(s.foods.length) }));
  return [
    ...SHELVES.map(({ title, groups }) => ({
      title,
      groups: groups.flatMap((group) => sections.filter((s) => s.group === group)),
    })),
    { title: LOOSE, groups: sections.filter((s) => !PLACED.has(s.group)) },
  ].filter((shelf) => shelf.groups.length > 0);
}

/** Qué porcentaje de la energía aporta cada uno, sin redondear. */
export type EnergyProfile = Record<AtwaterPartKey, number>;

/** null si no aporta energía (agua, sal). */
export function energyProfile(per100: AtwaterMacros): EnergyProfile | null {
  const { shares, main } = energySource(per100);
  if (!main) return null;
  const of = (part: AtwaterPartKey) => shares.find(({ key }) => key === part)?.percent ?? 0;
  return { protein: of("protein"), carbs: of("carbs"), fat: of("fat"), alcohol: of("alcohol") };
}

/** El promedio de los que aportan energía; null si no aporta ninguno. */
export function averageEnergy(profiles: readonly (EnergyProfile | null)[]): EnergyProfile | null {
  const some = profiles.filter((p) => p !== null);
  if (some.length === 0) return null;
  const mean = (part: AtwaterPartKey) => some.reduce((sum, p) => sum + p[part], 0) / some.length;
  return { protein: mean("protein"), carbs: mean("carbs"), fat: mean("fat"), alcohol: mean("alcohol") };
}

export interface FoodSearch {
  query: string;
  /** "" = todos. */
  group: string;
  /** "name": como llegan, o por coincidencia si se está buscando. */
  sort: FoodSortKey;
}

export function findFoods<T extends Grouped & SearchableFood & Record<Exclude<FoodSortKey, "name">, number>>(
  foods: readonly T[],
  { query, group, sort }: FoodSearch,
): readonly T[] {
  const inGroup = group ? foods.filter((f) => f.group === group) : foods;
  if (query.trim() === "") return sortFoodsBy(inGroup, sort);
  // Solo signos: no nombran a ninguno.
  if (foodSearchText(query) === "") return [];
  return sortFoodsBy(searchFoods(inGroup, query), sort);
}
