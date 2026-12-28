// La lista de menús sin React: con cuál abre, qué menú dice la dirección y a cuál lleva cada tecla.
import type { PlanShape } from "@nutri-bot/core";
import { parseDayParam, toDayParam } from "@/components/weekly-menu/day-param";
import type { DaySelection } from "@/components/weekly-menu/day-selector";

export const MENU_PARAM = "menu";
export const DAY_PARAM = "dia";
const LIST = "/plantillas";

/** El menú que se está editando (/plantillas/<id>); null en la lista y en «Diseños de PDF». */
export function editedInHref(href: string): string | null {
  const id = /^\/plantillas\/([^/]+)$/.exec(new URL(href).pathname)?.[1];
  return id && id !== "disenos" ? decodeURIComponent(id) : null;
}
export const menuInHref = (href: string): string | null => editedInHref(href) ?? new URL(href).searchParams.get(MENU_PARAM);
export const dayInHref = (href: string): DaySelection | null => parseDayParam(new URL(href).searchParams.get(DAY_PARAM));

/** La lista con ese menú abierto, en ese día si se eligió uno. */
export function hrefWithMenu(href: string, id: string | null, day: DaySelection | null = null): string {
  const url = new URL(href);
  url.pathname = LIST;
  const params = { [MENU_PARAM]: id, [DAY_PARAM]: day && toDayParam(day) };
  for (const [name, value] of Object.entries(params)) {
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
  }
  return url.toString();
}

const withDay = (href: string, day: DaySelection | null, join: string) => (day ? `${href}${join}${DAY_PARAM}=${toDayParam(day)}` : href);
export const editorHref = (id: string, day: DaySelection | null) => withDay(`${LIST}/${encodeURIComponent(id)}`, day, "?");
export const readerHref = (id: string, day: DaySelection | null) => withDay(`${LIST}?${MENU_PARAM}=${encodeURIComponent(id)}`, day, "&");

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
