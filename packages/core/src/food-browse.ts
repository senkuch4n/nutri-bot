import { ATWATER, atwaterBreakdown, type AtwaterMacros, type AtwaterPartKey } from "./nutrition";

/** Por qué se puede ordenar la lista de alimentos: el nombre o un valor cada 100 g. */
export type FoodSortKey = "name" | "kcalPer100" | "proteinPer100" | "carbsPer100" | "fatPer100";

/** Por nombre: el orden en que llegan (la base ya los trae así). Por un valor: de mayor a menor, empates como llegan. */
export function sortFoodsBy<T extends Record<Exclude<FoodSortKey, "name">, number>>(
  foods: readonly T[],
  key: FoodSortKey,
): readonly T[] {
  return key === "name" ? foods : [...foods].sort((a, b) => b[key] - a[key]);
}

export interface EnergyShare {
  key: AtwaterPartKey;
  /** Porcentaje de la energía, sin redondear. */
  percent: number;
}

/** De dónde sale la energía del alimento. `main` es la fuente mayor; null si no aporta (agua, sal). */
export function energySource(per100: AtwaterMacros): {
  shares: EnergyShare[];
  main: { label: string; percent: number } | null;
} {
  const parts = atwaterBreakdown(per100).parts.map((p) => ({ ...p, raw: p.grams * ATWATER[p.key] }));
  const total = parts.reduce((sum, p) => sum + p.raw, 0);
  const shares = parts.map((p) => ({ key: p.key, percent: total > 0 ? (p.raw / total) * 100 : 0 }));
  if (total <= 0) return { shares, main: null };
  const top = parts.reduce((max, p) => (p.raw > max.raw ? p : max));
  return { shares, main: { label: top.label.toLowerCase(), percent: Math.round((top.raw / total) * 100) } };
}

/** Gramos escritos a mano ("37,5"); 0 si no es una cantidad positiva. */
export function parsePortionGrams(text: string): number {
  const grams = Number(text.trim().replace(",", "."));
  return Number.isFinite(grams) && grams > 0 ? grams : 0;
}

/** Letra con la que se ubica un alimento en el orden alfabético, en mayúscula y sin tilde (la Ñ queda); "#" si no es una letra. */
export function foodInitial(name: string): string {
  const first = name.trim().charAt(0).toUpperCase();
  if (first === "Ñ") return first;
  const plain = first.normalize("NFD").charAt(0);
  return /[A-Z]/.test(plain) ? plain : "#";
}
