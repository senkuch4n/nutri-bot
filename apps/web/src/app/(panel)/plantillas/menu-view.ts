import {
  PLAN_SHAPE_TEXT, WEEKDAYS, WEEKDAY_LABELS, foodSearchText, formatPlanKcal, planKcalUnit, type PlanShape, type Weekday,
} from "@nutri-bot/core";

// Un menú (una plantilla) como se lee en la lista y al lado de ella: solo datos planos, y lo que dice cada renglón.
// Lo arma to-menu-view.ts en el servidor. `kcal: null` es "no se sabe" y nunca se muestra como 0.

export interface MenuFood {
  id: string;
  name: string;
  note: string | null;
  /** Medida casera o porciones: "2 rebanadas". */
  amount: string | null;
  /** "50 g" */
  grams: string | null;
}
export interface MenuServing {
  kcal: number | null;
  /** Hay algo sin kcal que la suma no cuenta. */
  partial: boolean;
  foods: MenuFood[];
}
export interface MenuMeal {
  id: string;
  name: string;
  /** Cambia cada día: `servings` tiene uno por día de la semana. Si no, uno solo. */
  perDay: boolean;
  /** Para elegir una; sus kcal son el promedio. */
  options: boolean;
  servings: MenuServing[];
}
export interface MenuView {
  id: string;
  title: string;
  notes: string | null;
  draft: boolean;
  imported: boolean;
  /** Avisos del importador que quedan por revisar. */
  notices: number;
  /** planSearchText(…) */
  searchText: string;
  shape: Pick<PlanShape, "kind" | "weekly" | "optionsOnly" | "kcal" | "partial" | "missing">;
  meals: MenuMeal[];
  /** Los siete días de una semana; null si es siempre el mismo. */
  days: Pick<MenuServing, "kcal" | "partial">[] | null;
  /** Con cuál abre: el primero que tiene algo cargado. */
  firstDay: Weekday;
  texts: { id: string; title: string; body: string }[];
}

export const PARTIAL = "suma parcial";

/** Todavía no hay nada para comer: ni PDF ni paciente que lo pueda usar. */
export const isBlank = ({ shape: { missing } }: MenuView) => missing !== null && missing !== "QUANTITIES";

/** El nombre en la lista: en el grupo de semanas, sin repetir que es una. */
export const listTitle = ({ title, shape }: MenuView) => (shape.kind === "WEEK" && title.replace(/,\s*semana completa\s*$/i, "").trim()) || title;

/** Debajo del nombre, en la lista: solo lo que cambia cómo se lee el número, o lo que falta. */
export function menuAbout(menu: MenuView): string {
  const { shape, draft } = menu;
  if (draft) return "";
  if (isBlank(menu)) return PLAN_SHAPE_TEXT.missing[shape.missing!];
  const said = [shape.optionsOnly && shape.kcal !== null ? "kcal en promedio" : "", shape.partial ? PARTIAL : ""].filter(Boolean).join(", ");
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** De qué es el número grande. */
export const menuUnit = ({ shape }: MenuView) => `${planKcalUnit(shape)}${shape.partial ? `, ${PARTIAL}` : ""}`;

/** Si todavía no se puede usar, qué falta. */
export function menuPending(menu: MenuView): string | null {
  const { draft, notices, shape } = menu;
  if (draft) return `${notices === 0 ? "Revisalo" : notices === 1 ? "Revisá el aviso" : `Revisá los ${notices} avisos`} y publicalo para poder usarlo.`;
  if (isBlank(menu)) return `Agregá ${shape.missing === "MEALS" ? "las comidas" : "los alimentos"} para poder usarlo.`;
  return null;
}

/** Debajo del nombre de una comida. Con una sola opción no hay nada que elegir. */
export function mealText({ options }: Pick<MenuMeal, "options">, { kcal, partial, foods }: MenuServing): string | null {
  const choose = options && foods.length > 1;
  if (kcal === null) return choose ? "Elegí una" : null;
  const known = `${formatPlanKcal(kcal)} kcal`;
  return `${choose ? `Elegí una, ${known} en promedio` : known}${partial ? `, ${PARTIAL}` : ""}`;
}

export const servingOn = (meal: MenuMeal, day: Weekday): MenuServing => meal.servings[meal.perDay ? WEEKDAYS.indexOf(day) : 0]!;

/** Un día tiene algo suyo: lo que es igual todos los días no lo carga. */
export const isDayLoaded = (menu: MenuView, day: Weekday) => menu.meals.some((meal) => meal.perDay && servingOn(meal, day).foods.length > 0);

/** Por qué un día no tiene kcal; null si las tiene. */
export function dayText(menu: MenuView, day: Weekday): string | null {
  if (menu.days?.[WEEKDAYS.indexOf(day)]?.kcal != null) return null;
  return `${WEEKDAY_LABELS[day].long}, ${isDayLoaded(menu, day) ? "sin cantidades" : "sin cargar"}`;
}

/** En el medio de una frase: "Con cáscara" → "con cáscara", pero una sigla queda como está. */
const inline = (text: string) => (/^\p{Lu}\p{Lu}/u.test(text) ? text : text.charAt(0).toLocaleLowerCase("es-AR") + text.slice(1));

/** Dónde está el alimento que se buscó: "Almuerzo del lunes: lentejas". null si alcanza con el nombre del menú o no es un alimento. */
export function foundIn({ title, meals }: MenuView, query: string): string | null {
  const name = foodSearchText(title);
  const words = foodSearchText(query).split(" ").filter((word) => word !== "" && !name.includes(word));
  if (words.length === 0) return null;
  for (const meal of meals) {
    for (const [i, { foods }] of meal.servings.entries()) {
      const food = foods.find((candidate) => words.every((word) => foodSearchText(candidate.name).includes(word)));
      if (food) return `${meal.name}${meal.perDay ? ` del ${WEEKDAY_LABELS[WEEKDAYS[i]!].lower}` : ""}: ${inline(food.name)}`;
    }
  }
  return null;
}
