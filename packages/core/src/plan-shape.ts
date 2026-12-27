/**
 * La forma de una plantilla: qué comidas tiene su día (o cada día de su semana) y cuántas kcal vale cada una. Es lo que
 * dibuja Plantillas. Las cuentas son las de weekly-menu.ts, las mismas que muestra la plantilla abierta. `null` es "no se
 * sabe" (texto libre, sin cantidades) y nunca se muestra como cero. En las sumas no aporta nada: el promedio de una semana
 * cuenta igual un día cargado solo con texto libre, como la plantilla abierta.
 */
import { energySource } from "./food-browse";
import type { Macros } from "./nutrition";
import { foodSearchText, matchesFoodQuery } from "./food-search";
import type { TemplateStatusKey } from "./plan-templates";
import {
  WEEKDAYS, WEEKDAY_LABELS, computeWeeklyTotals, itemsForDay, mealTotalForDay,
  type Weekday, type WeeklyMenuItem, type WeeklyMenuMeal,
} from "./weekly-menu";

export interface PlanShapeItem extends WeeklyMenuItem {
  /** Receta con ingredientes sin contar: sus kcal son un mínimo. */
  incomplete?: boolean;
  /** Gramos de alcohol: dan energía y no están en los macros. */
  alcohol?: number;
  /** Cómo se llama. De lo que no tiene kcal se dibuja su largo, como un renglón escrito. */
  text?: string;
}
export interface PlanShapeMeal extends WeeklyMenuMeal {
  name: string;
  items: PlanShapeItem[];
}
export interface PlanShapeSource {
  status: TemplateStatusKey;
  meals: readonly PlanShapeMeal[];
}

/** De dónde sale la energía, de 0 a 1. */
export interface EnergyShares {
  protein: number;
  carbs: number;
  fat: number;
  alcohol: number;
}

/** Lo que mide una columna. Con `kcal` null no hay nada que medir. */
export interface PlanMeasure {
  kcal: number | null;
  macros: Macros | null;
  /** Gramos. */
  alcohol: number;
  /** Reparto de lo que se cuenta; null si no hay macros (agua) o no se sabe. */
  shares: EnergyShares | null;
  /** Hay algo sin kcal que esta suma no cuenta. */
  partial: boolean;
  /** Lo que no tiene kcal: el largo de cada texto. */
  lines: number[];
}

export interface PlanMealShape extends PlanMeasure {
  id: string;
  name: string;
  /** Sin alimentos. */
  empty: boolean;
  /** Comida para elegir una: opciones con kcal y opciones en total. Sus kcal son el promedio. */
  options: { counted: number; total: number } | null;
  /** Cada opción por separado, si hay más de una y alguna se puede medir. */
  choices: Omit<PlanMeasure, "partial">[] | null;
  /** De la opción con menos kcal a la que tiene más, si no se leen iguales. */
  range: { min: number; max: number } | null;
}
export interface PlanDayShape extends PlanMeasure {
  /** null: el mismo día siempre. */
  weekday: Weekday | null;
  /** Todas las comidas; ninguna si es un día de una semana y no está cargado. */
  meals: PlanMealShape[];
}

/** El estante de la plantilla. */
export type PlanKind = "DAY" | "WEEK" | "OPTIONS" | "UNFINISHED";
/** Por qué no hay kcal. */
export type PlanMissing = "MEALS" | "FOODS" | "DAYS" | "QUANTITIES";

export interface PlanShape {
  kind: PlanKind;
  weekly: boolean;
  /** Todas las comidas son para elegir una. */
  optionsOnly: boolean;
  /** Uno, o los siete de la semana (los que no están cargados, sin comidas). */
  days: PlanDayShape[];
  /** Total del día, o promedio de los días cargados. */
  kcal: number | null;
  macros: Macros | null;
  /** Hay algo sin kcal que la suma no cuenta. */
  partial: boolean;
  missing: PlanMissing | null;
}

/** Una receta con todos los ingredientes sin contar da 0, pero no vale 0: no se sabe. */
export function isKcalUnknown(macros: Macros | null, incomplete = false): boolean {
  return macros === null || (incomplete && macros.kcal === 0);
}

/** Una receta sin nada contado no entra en ninguna suma. */
function knownMeals(meals: readonly PlanShapeMeal[]): PlanShapeMeal[] {
  return meals.map((meal) => ({
    ...meal,
    items: meal.items.map((item) => (isKcalUnknown(item.macros, item.incomplete) ? { ...item, macros: null } : item)),
  }));
}

/** Las mismas comidas midiendo el alcohol, para sumarlo y promediarlo con las reglas de los macros (weekly-menu.ts). */
function alcoholMeal<T extends PlanShapeMeal>(meal: T): T {
  return {
    ...meal,
    items: meal.items.map((item) => ({ ...item, macros: item.macros && { kcal: 0, protein: item.alcohol ?? 0, carbs: 0, fat: 0, fiber: 0 } })),
  };
}

/** De dónde sale la energía de unos macros y unos gramos de alcohol; null si no aportan. */
export function energyShares(macros: Macros | null, alcohol: number): EnergyShares | null {
  if (!macros) return null;
  const { shares, main } = energySource({ protein: macros.protein, carbs: macros.carbs, fat: macros.fat, alcohol });
  const of = (key: keyof EnergyShares) => (shares.find((share) => share.key === key)?.percent ?? 0) / 100;
  return main ? { protein: of("protein"), carbs: of("carbs"), fat: of("fat"), alcohol: of("alcohol") } : null;
}

const measure = (macros: Macros | null, alcohol = 0) => ({
  kcal: macros?.kcal ?? null, macros, alcohol: macros ? alcohol : 0, shares: energyShares(macros, alcohol),
});
const linesOf = (items: readonly PlanShapeItem[]) => items.filter((item) => item.macros === null).map((item) => item.text?.length ?? 0);

function mealShape(meal: PlanShapeMeal, day: Weekday): PlanMealShape {
  const items = itemsForDay(meal, day);
  const counted = items.filter((item) => item.macros !== null).length;
  const { macros, optionsRange } = mealTotalForDay(meal, day);
  const [min, max] = [optionsRange?.minKcal ?? 0, optionsRange?.maxKcal ?? 0];
  return {
    id: meal.id,
    name: meal.name,
    ...measure(counted > 0 ? macros : null, mealTotalForDay(alcoholMeal(meal), day).macros.protein),
    partial: counted > 0 && isPartial(meal.isOptions, items),
    lines: linesOf(items),
    empty: items.length === 0,
    options: meal.isOptions ? { counted, total: items.length } : null,
    choices: meal.isOptions && counted > 0 && items.length > 1 ? items.map((item) => ({ ...measure(item.macros, item.alcohol), lines: linesOf([item]) })) : null,
    range: formatPlanKcal(min) !== formatPlanKcal(max) ? { min, max } : null,
  };
}

/** Todas las comidas como quedan ese día, también si el día no está cargado. */
export function planMealShapes(meals: readonly PlanShapeMeal[], day: Weekday): PlanMealShape[] {
  return knownMeals(meals).map((meal) => mealShape(meal, day));
}

/** Al promedio de una comida para elegir no le falta nada porque una opción no tenga kcal. */
function isPartial(isOptions: boolean, items: readonly PlanShapeItem[]): boolean {
  return (
    items.some((item) => item.incomplete) ||
    (items.some((item) => item.macros === null) && !(isOptions && items.some((item) => item.macros)))
  );
}

export function planShape({ status, meals: source }: PlanShapeSource): PlanShape {
  const meals = knownMeals(source);
  const totals = computeWeeklyTotals(meals);
  const alcohol = computeWeeklyTotals(meals.map(alcoholMeal)).days;
  const weekly = totals.isWeekly;
  const days = (weekly ? WEEKDAYS : WEEKDAYS.slice(0, 1)).map((day): PlanDayShape => {
    const shapes = !weekly || totals.loadedDays.includes(day) ? meals.map((meal) => mealShape(meal, day)) : [];
    const known = shapes.some((meal) => meal.kcal !== null);
    return {
      weekday: weekly ? day : null,
      ...measure(known ? totals.days[day].macros : null, alcohol[day].macros.protein),
      meals: shapes,
      lines: shapes.flatMap((meal) => meal.lines),
      partial: known && meals.some((meal) => isPartial(meal.isOptions, itemsForDay(meal, day))),
    };
  });
  const known = days.some((day) => day.kcal !== null);
  const macros = known ? (weekly ? totals.weeklyAverage : totals.days.MON.macros) : null;
  const kcal = macros?.kcal ?? null;
  const optionsOnly = meals.length > 0 && meals.every((meal) => meal.isOptions);

  let missing: PlanMissing | null = null;
  if (meals.length === 0) missing = "MEALS";
  else if (meals.every((meal) => meal.items.length === 0)) missing = "FOODS";
  else if (totals.loadedDays.length === 0) missing = "DAYS";
  else if (kcal === null) missing = "QUANTITIES";

  let kind: PlanKind = "DAY";
  if (status === "DRAFT" || (missing !== null && missing !== "QUANTITIES")) kind = "UNFINISHED";
  else if (optionsOnly) kind = "OPTIONS";
  else if (weekly) kind = "WEEK";

  return { kind, weekly, optionsOnly, days, kcal, macros, partial: kcal !== null && meals.some((meal) => isPartial(meal.isOptions, meal.items)), missing };
}

export const PLAN_SHAPE_TEXT = {
  kinds: {
    DAY: "Planes de un día", WEEK: "Planes de la semana", OPTIONS: "Opciones para elegir", UNFINISHED: "Para terminar",
  } satisfies Record<PlanKind, string>,
  /** Qué es cada estante. */
  about: {
    DAY: "El mismo menú todos los días",
    WEEK: "Un menú para cada día",
    OPTIONS: "Varias opciones por comida, se elige una",
    UNFINISHED: "Les falta algo para poder usarlas",
  } satisfies Record<PlanKind, string>,
  toReview: "Borrador para revisar",
  noMeals: "Todavía no tiene comidas",
  howToRead: "En cada plan, la columna más alta es la comida con más kcal. Los colores dicen de dónde salen:",
  mealCount: (n: number) => (n === 1 ? "1 comida" : `${n} comidas`),
  missing: {
    MEALS: "Sin comidas",
    FOODS: "Sin alimentos",
    DAYS: "Sin días cargados",
    QUANTITIES: "Sin cantidades",
  } satisfies Record<PlanMissing, string>,
  noKcal: "sin kcal",
  partial: "Suma parcial",
  search: "Nombre o alimento",
  clearSearch: "Borrar la búsqueda",
  noMatches: (query: string) => `No hay plantillas con “${query}”.`,
  count: (n: number, total: number) => `${n === total ? total : `${n} de ${total}`} ${total === 1 ? "plantilla" : "plantillas"}`,
  drafts: (n: number) => (n === 1 ? "1 borrador para revisar" : `${n} borradores para revisar`),
} as const;

const integerFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0, useGrouping: true });

/** Kcal sin decimales y sin unidad, redondeadas como en el resto de la app: "1.846". */
export function formatPlanKcal(kcal: number): string {
  return integerFormat.format(kcal);
}

/** De qué es el número grande. */
export function planKcalUnit(shape: Pick<PlanShape, "weekly" | "optionsOnly">): string {
  if (shape.optionsOnly) return "kcal en promedio";
  return shape.weekly ? "kcal por día en promedio" : "kcal por día";
}

/** El número grande de la superficie y lo que dice al lado: de la plantilla entera, o de un día de su semana. */
export function planFigure(shape: PlanShape, weekday: Weekday | null): { kcal: number | null; macros: Macros | null; text: string; partial: boolean } {
  const day = shape.days.find((d) => weekday !== null && d.weekday === weekday);
  if (!day || shape.kcal === null) {
    const text = shape.kcal === null ? PLAN_SHAPE_TEXT.missing[shape.missing ?? "QUANTITIES"] : planKcalUnit(shape);
    return { kcal: shape.kcal, macros: shape.macros, text, partial: shape.partial };
  }
  const { lower } = WEEKDAY_LABELS[day.weekday!];
  const average = formatPlanKcal(shape.kcal);
  const { kcal, macros, partial } = day;
  if (kcal !== null) return { kcal, macros, text: `kcal el ${lower}, ${average} en promedio`, partial };
  const why = day.lines.length > 0 ? PLAN_SHAPE_TEXT.missing.QUANTITIES : "Sin cargar";
  return { kcal, macros, text: `${why} el ${lower}. ${average} ${planKcalUnit(shape)}`, partial };
}

/** "Editada el 25 dic", en la zona del consultorio; con el año si no es el de `now`. */
export function planEditedText(updatedAt: Date, timeZone: string, now: Date = new Date()): string {
  const year = (date: Date) => new Intl.DateTimeFormat("es-AR", { year: "numeric", timeZone }).format(date);
  const date = new Intl.DateTimeFormat("es-AR", {
    day: "numeric", month: "short", timeZone, ...(year(updatedAt) === year(now) ? {} : { year: "numeric" }),
  }).format(updatedAt);
  return `Editada el ${date}`;
}

function describeMeal({ name, kcal, options }: PlanMealShape): string {
  const value = kcal === null ? PLAN_SHAPE_TEXT.noKcal : formatPlanKcal(kcal);
  if (!options || options.total < 2) return `${name} ${value}`;
  return `${name} ${value}${kcal === null ? "" : " en promedio"} (a elegir entre ${options.total})`;
}

/** Lo que dice el dibujo, en palabras. */
export function describePlanShape(shape: PlanShape): string {
  const parts: string[] = [];
  if (shape.kcal === null) parts.push(PLAN_SHAPE_TEXT.missing[shape.missing ?? "QUANTITIES"]);
  else parts.push(`${formatPlanKcal(shape.kcal)} ${planKcalUnit(shape)}${shape.partial ? ", suma parcial" : ""}`);

  if (!shape.weekly) {
    parts.push(shape.days.flatMap((day) => day.meals.filter((meal) => !meal.empty).map(describeMeal)).join(", "));
  } else {
    parts.push([...new Set(shape.days.flatMap((day) => day.meals.filter((meal) => !meal.empty).map((meal) => meal.name)))].join(", "));
    if (shape.kcal !== null) {
      const days = shape.days.map(({ weekday, kcal, meals }, i) => {
        const { long, lower } = WEEKDAY_LABELS[weekday!];
        const value = kcal !== null ? formatPlanKcal(kcal) : meals.length > 0 ? PLAN_SHAPE_TEXT.noKcal : "sin cargar";
        return `${i === 0 ? long : lower} ${value}`;
      });
      parts.push(days.join(", "));
    }
  }
  return parts.filter(Boolean).join(". ");
}

/** El alcohol se nombra solo donde dice algo: desde un 2 % de la energía. */
export function hasAlcohol({ shares }: Pick<PlanMeasure, "shares">): boolean {
  return (shares?.alcohol ?? 0) >= 0.02;
}

/** Una columna (una comida o un día entero) en palabras, con lo que sus colores muestran. */
export function describePlanColumn(name: string, column: PlanMealShape | PlanDayShape): string {
  const { kcal, macros, alcohol, partial } = column;
  const meal = "empty" in column ? column : null;
  if (kcal === null || !macros) {
    if (meal ? meal.empty : column.lines.length === 0) return `${name}, ${meal ? "sin alimentos" : "sin cargar"}`;
    return `${name}, ${PLAN_SHAPE_TEXT.noKcal}`;
  }
  const grams = (value: number) => `${integerFormat.format(value)} g`;
  return [
    name,
    meal?.choices ? `elegí una de ${meal.choices.length}` : null,
    meal?.range ? `de ${formatPlanKcal(meal.range.min)} a ${formatPlanKcal(meal.range.max)} kcal, ${formatPlanKcal(kcal)} en promedio` : `${formatPlanKcal(kcal)} kcal`,
    partial ? "suma parcial" : null,
    `proteínas ${grams(macros.protein)}`,
    `carbohidratos ${grams(macros.carbs)}`,
    `grasas ${grams(macros.fat)}`,
    hasAlcohol(column) ? `alcohol ${grams(alcohol)}` : null,
  ].filter(Boolean).join(", ");
}

/** Hasta dónde llega una columna: en una comida para elegir, la opción con más kcal. */
export function planPeak(column: PlanMealShape | PlanDayShape): number {
  return ("range" in column ? column.range?.max : undefined) ?? column.kcal ?? 0;
}

/** Las kcal que llenan un riel de la plantilla abierta: su columna más alta llega al 85 % y arriba queda lugar para la cifra. */
export function planTrack(kcals: readonly (number | null)[]): number {
  return Math.max(1, ...kcals.map((kcal) => kcal ?? 0)) / 0.85;
}

const LINKING = new Set(["a", "al", "con", "de", "del", "el", "en", "la", "las", "los", "para", "por"]);

/** Nombres para donde no entra el completo: "Colación de la mañana" → "Colación mañana". Si dos quedan iguales, van completos. */
export function shortMealNames(names: readonly string[]): string[] {
  const isLinking = (word: string) => LINKING.has(word.toLocaleLowerCase("es-AR"));
  const short = names.map((name) => {
    const words = name.trim().split(/\s+/);
    if (words.length < 3 || isLinking(words[0]!)) return name;
    return words.filter((word, i) => i === words.length - 1 || !isLinking(word)).join(" ");
  });
  return names.map((name, i) => (short.some((other, j) => j !== i && other === short[i]) ? name : short[i]!));
}

const collator = new Intl.Collator("es", { sensitivity: "base" });
const KINDS = Object.keys(PLAN_SHAPE_TEXT.kinds) as PlanKind[];

/** Los estantes con algo, cada uno de menos a más kcal (sin kcal, al final). */
export function groupPlans<T extends { title: string; shape: PlanShape }>(plans: readonly T[]): { kind: PlanKind; title: string; plans: T[] }[] {
  const order = ({ shape }: T) => shape.kcal ?? Number.MAX_VALUE;
  return KINDS.map((kind) => ({
    kind,
    title: PLAN_SHAPE_TEXT.kinds[kind],
    plans: plans
      .filter((plan) => plan.shape.kind === kind)
      .sort((a, b) => order(a) - order(b) || collator.compare(a.title, b.title)),
  })).filter((group) => group.plans.length > 0);
}

/** Texto en el que se busca: nombre, notas, comidas y alimentos (recetas y texto libre incluidos). */
export function planSearchText(plan: { title: string; notes: string | null; meals: readonly string[]; foods: readonly string[] }): string {
  return foodSearchText([plan.title, plan.notes ?? "", ...new Set([...plan.meals, ...plan.foods])].join(" "));
}

export function filterPlans<T extends { searchText: string }>(plans: readonly T[], query: string): T[] {
  return plans.filter((plan) => matchesFoodQuery(plan.searchText, query));
}
