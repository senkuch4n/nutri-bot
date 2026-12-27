// La lista de menús sin React: con cuál abre, qué menú dice la dirección y a cuál lleva cada tecla.
import type { PlanShape } from "@nutri-bot/core";

export const MENU_PARAM = "menu";

export const menuInHref = (href: string): string | null => new URL(href).searchParams.get(MENU_PARAM);

export function hrefWithMenu(href: string, id: string | null): string {
  const url = new URL(href);
  if (id === null) url.searchParams.delete(MENU_PARAM);
  else url.searchParams.set(MENU_PARAM, id);
  return url.toString();
}

/** A qué menú lleva una tecla; null si no es una de la lista. `ids`: los que se ven, en su orden. */
export function stepTo(ids: readonly string[], current: string, key: string): string | null {
  const at = ids.indexOf(current);
  const last = ids.length - 1;
  const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: last }[key];
  if (next === undefined || last < 0) return null;
  return ids[Math.max(0, Math.min(next, last))]!;
}

/**
 * Con cuál abre si la dirección no dice ninguno: el que mejor muestra qué es un menú, un día completo con todas sus comidas. Si no hay, una
 * semana, después uno de opciones y, si no hay otro, uno sin terminar. `menus`: en el orden de la lista, al menos uno.
 */
export function firstToShow<T extends { shape: Pick<PlanShape, "kind" | "optionsOnly">; meals: readonly unknown[] }>(menus: readonly T[]): T {
  const finished = menus.filter(({ shape }) => shape.kind !== "UNFINISHED");
  const whole = finished.filter(({ shape }) => !shape.optionsOnly);
  const days = whole.filter(({ shape }) => shape.kind === "DAY");
  const most = Math.max(...days.map(({ meals }) => meals.length));
  return days.find(({ meals }) => meals.length === most) ?? whole[0] ?? finished[0] ?? menus[0]!;
}
