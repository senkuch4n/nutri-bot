import type { FoodSearch } from "@nutri-bot/core";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { whole } from "./food-row";

/** Lo que se está mirando. Sin nada elegido, los estantes. */
export interface View extends FoodSearch {
  /** Los que están fuera de los planes, en lugar de los que se usan. */
  inactive: boolean;
}
export const HOME: View = { query: "", group: "", sort: "name", inactive: false };
export const isHome = (v: View) => !v.query.trim() && !v.group && !v.inactive;
export const isFiltering = (v: View) => Boolean(v.query.trim() || v.group);
/** Un grupo abierto, sin buscar adentro. */
export const inGroup = (v: View) => Boolean(v.group && !v.query.trim());

export const foodsText = (n: number) => `${whole.format(n)} ${n === 1 ? "alimento" : "alimentos"}`;

/** Dónde se está: el título de la pantalla y lo que dice al lado. */
export function placeText(view: View, count: number): { heading: string; status: string } {
  const query = view.query.trim();
  const off = view.inactive ? " fuera de tus planes" : "";
  if (query) return { heading: "Resultados", status: count > 0 ? `${foodsText(count)} con «${query}»${off}` : "Sin coincidencias" };
  if (view.group) return { heading: foodGroupShortLabel(view.group), status: `${foodsText(count)}${off}` };
  return { heading: view.inactive ? "Fuera de tus planes" : "Alimentos", status: foodsText(count) };
}
