import { ATWATER, atwaterBreakdown, type AtwaterMacros, type AtwaterPartKey } from "./nutrition";

/** Por qué se puede ordenar la lista de alimentos: el nombre o un valor cada 100 g. */
export type FoodSortKey = "name" | "kcalPer100" | "proteinPer100" | "carbsPer100" | "fatPer100" | "fiberPer100";

/** Los valores por los que se ordena. La fibra puede no estar informada (null), que no es un 0. */
export type SortableFood = Record<Exclude<FoodSortKey, "name" | "fiberPer100">, number> & { fiberPer100?: number | null };

/** Por nombre: el orden en que llegan (la base ya los trae así). Por un valor: de mayor a menor, empates como llegan y al final los que no lo informan. */
export function sortFoodsBy<T extends SortableFood>(
  foods: readonly T[],
  key: FoodSortKey,
): readonly T[] {
  return key === "name" ? foods : [...foods].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1));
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

export interface EnergyReading {
  /** Dicho en una oración, para leerlo sin interpretar un gráfico. */
  text: string;
  /** Porcentajes enteros que suman 100 (todos 0 si no aporta energía). */
  percent: Record<AtwaterPartKey, number>;
  /** Los que nombra la oración. */
  main: readonly AtwaterPartKey[];
}

const FROM: Record<AtwaterPartKey, string> = {
  protein: "de las proteínas",
  carbs: "de los carbohidratos",
  fat: "de las grasas",
  alcohol: "del alcohol",
};

/** De dónde vienen las calorías del alimento, en palabras. */
export function readEnergy(per100: AtwaterMacros): EnergyReading {
  const { shares, main } = energySource(per100);
  const percent: Record<AtwaterPartKey, number> = { protein: 0, carbs: 0, fat: 0, alcohol: 0 };
  if (!main) return { text: "No aporta calorías.", percent, main: [] };
  for (const share of shares) percent[share.key] = Math.floor(share.percent);
  // Lo que falta para 100 va a los que más perdieron al redondear.
  const missing = 100 - shares.reduce((sum, { key }) => sum + percent[key], 0);
  for (const { key } of [...shares].sort((a, b) => (b.percent % 1) - (a.percent % 1)).slice(0, missing)) percent[key] += 1;

  const [first, second] = [...shares].sort((a, b) => b.percent - a.percent).map(({ key }) => key) as [AtwaterPartKey, AtwaterPartKey];
  if (percent[first] >= 95) return { text: `Casi todas sus calorías vienen ${FROM[first]}.`, percent, main: [first] };
  const mostly = { text: `Sus calorías vienen sobre todo ${FROM[first]}.`, percent, main: [first] };
  if (percent[first] >= 60) return mostly;
  if (percent[first] + percent[second] >= 80) {
    return { text: `Sus calorías vienen ${FROM[first]} y ${FROM[second]}.`, percent, main: [first, second] };
  }
  // Más de la mitad de uno solo no es un reparto, aunque los otros dos vengan parejos.
  if (percent[first] > 50) return mostly;
  return { text: "Sus calorías están repartidas entre los tres macros.", percent, main: ["protein", "carbs", "fat"] };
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
