import type { FoodFactsData } from "./food-facts";

export interface FoodRow extends FoodFactsData {
  name: string;
  group: string;
  source: "SARA2" | "PROPIO";
  active: boolean;
}
/** Lo que se calcula una sola vez por alimento. */
export interface FoodItem extends FoodRow {
  searchText: string;
}

export const whole = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
export const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
/** Con menos de 10, un decimal dice más que un 0 redondeado. */
export const kcalText = (kcal: number) => (kcal > 0 && kcal < 9.95 ? upTo1 : whole).format(kcal);

/** "Acelga, cruda" es Acelga, y lo demás dice cómo viene. */
export function nameParts(name: string): { head: string; rest: string } {
  const at = name.indexOf(",");
  return at < 0 ? { head: name, rest: "" } : { head: name.slice(0, at), rest: name.slice(at) };
}

const MOST = 5;

/** El mismo alimento preparado o presentado de otra manera. */
export function otherForms<T extends Pick<FoodRow, "id" | "name" | "group">>(foods: readonly T[], food: T): { food: T; label: string }[] {
  const { head } = nameParts(food.name);
  return foods
    .filter((other) => other.id !== food.id && other.group === food.group && nameParts(other.name).head === head)
    .slice(0, MOST)
    .map((other) => ({ food: other, label: nameParts(other.name).rest.replace(/^,\s*/, "") || other.name }));
}
