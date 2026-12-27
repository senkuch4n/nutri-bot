/**
 * La forma de una plantilla: qué comidas tiene su día (o cada día de su semana) y cuántas kcal vale cada una. Es lo que
 * dibuja Plantillas. Las cuentas son las de weekly-menu.ts, las mismas que muestra la plantilla abierta. `null` es "no se
 * sabe" (texto libre, sin cantidades) y nunca se muestra como cero. En las sumas no aporta nada: el promedio de una semana
 * cuenta igual un día cargado solo con texto libre, como la plantilla abierta.
 */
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
}
export interface PlanShapeMeal extends WeeklyMenuMeal {
  name: string;
  items: PlanShapeItem[];
}
export interface PlanShapeSource {
  status: TemplateStatusKey;
  meals: readonly PlanShapeMeal[];
}

export interface PlanMealShape {
  id: string;
  name: string;
  /** En una comida para elegir, el promedio de sus opciones. */
  kcal: number | null;
  /** Comida para elegir una: opciones con kcal y opciones en total. */
  options: { counted: number; total: number } | null;
}
export interface PlanDayShape {
  /** null: el mismo día siempre. */
  weekday: Weekday | null;
  kcal: number | null;
  meals: PlanMealShape[];
  /** Hay algo sin kcal que la suma de este día no cuenta. */
  partial: boolean;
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
  /** Hay algo sin kcal que la suma no cuenta. */
  partial: boolean;
  missing: PlanMissing | null;
}

/** Una receta con todos los ingredientes sin contar da 0, pero no vale 0: no se sabe. */
export function isKcalUnknown(macros: Macros | null, incomplete = false): boolean {
  return macros === null || (incomplete && macros.kcal === 0);
}

function mealShape(meal: PlanShapeMeal, day: Weekday): PlanMealShape[] {
  const items = itemsForDay(meal, day);
  if (items.length === 0) return [];
  const counted = items.filter((item) => item.macros !== null).length;
  return [{
    id: meal.id,
    name: meal.name,
    kcal: counted > 0 ? mealTotalForDay(meal, day).macros.kcal : null,
    options: meal.isOptions ? { counted, total: items.length } : null,
  }];
}

/** Al promedio de una comida para elegir no le falta nada porque una opción no tenga kcal. */
function isPartial(isOptions: boolean, items: readonly PlanShapeItem[]): boolean {
  return (
    items.some((item) => item.incomplete) ||
    (items.some((item) => item.macros === null) && !(isOptions && items.some((item) => item.macros)))
  );
}

export function planShape({ status, meals: source }: PlanShapeSource): PlanShape {
  const meals = source.map((meal) => ({
    ...meal,
    items: meal.items.map((item) => (isKcalUnknown(item.macros, item.incomplete) ? { ...item, macros: null } : item)),
  }));
  const totals = computeWeeklyTotals(meals);
  const weekly = totals.isWeekly;
  const days = (weekly ? WEEKDAYS : WEEKDAYS.slice(0, 1)).map((day): PlanDayShape => {
    const shapes = totals.loadedDays.includes(day) ? meals.flatMap((meal) => mealShape(meal, day)) : [];
    const known = shapes.some((meal) => meal.kcal !== null);
    return {
      weekday: weekly ? day : null,
      kcal: known ? totals.days[day].macros.kcal : null,
      meals: shapes,
      partial: known && meals.some((meal) => isPartial(meal.isOptions, itemsForDay(meal, day))),
    };
  });
  const known = days.some((day) => day.kcal !== null);
  const kcal = known && totals.weeklyAverage ? (weekly ? totals.weeklyAverage : totals.days.MON.macros).kcal : null;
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

  return { kind, weekly, optionsOnly, days, kcal, partial: kcal !== null && meals.some((meal) => isPartial(meal.isOptions, meal.items)), missing };
}

export const PLAN_SHAPE_TEXT = {
  kinds: { DAY: "Un día", WEEK: "Semana completa", OPTIONS: "Para elegir", UNFINISHED: "Para terminar" } satisfies Record<PlanKind, string>,
  missing: {
    MEALS: "Sin comidas",
    FOODS: "Sin alimentos",
    DAYS: "Sin días cargados",
    QUANTITIES: "Sin cantidades",
  } satisfies Record<PlanMissing, string>,
  noKcal: "sin kcal",
  partial: "Suma parcial",
  open: "Ver plantilla",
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
export function planFigure(shape: PlanShape, weekday: Weekday | null): { kcal: number | null; text: string; partial: boolean } {
  const day = shape.days.find((d) => weekday !== null && d.weekday === weekday);
  if (!day || shape.kcal === null) {
    const text = shape.kcal === null ? PLAN_SHAPE_TEXT.missing[shape.missing ?? "QUANTITIES"] : planKcalUnit(shape);
    return { kcal: shape.kcal, text, partial: shape.partial };
  }
  const { lower } = WEEKDAY_LABELS[day.weekday!];
  const average = formatPlanKcal(shape.kcal);
  if (day.kcal !== null) return { kcal: day.kcal, text: `kcal el ${lower}, ${average} en promedio`, partial: day.partial };
  const why = day.meals.length > 0 ? PLAN_SHAPE_TEXT.missing.QUANTITIES : "Sin cargar";
  return { kcal: null, text: `${why} el ${lower}. ${average} ${planKcalUnit(shape)}`, partial: false };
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
    parts.push(shape.days.flatMap((day) => day.meals.map(describeMeal)).join(", "));
  } else {
    parts.push([...new Set(shape.days.flatMap((day) => day.meals.map((meal) => meal.name)))].join(", "));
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

/** La escala común de los estantes: las kcal del día más alto. */
export function planScale(plans: readonly { shape: PlanShape }[]): number {
  return Math.max(1, ...plans.flatMap(({ shape }) => shape.days.map((day) => day.kcal ?? 0)));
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

/** La última editada que se puede usar; si ninguna está terminada, la última de todas. */
export function lastEditedPlan<T extends { shape: PlanShape; updatedAt: Date }>(plans: readonly T[]): T | undefined {
  const recent = [...plans].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  return recent.find((plan) => plan.shape.kind !== "UNFINISHED") ?? recent[0];
}

/** Texto en el que se busca: nombre, notas, comidas y alimentos (recetas y texto libre incluidos). */
export function planSearchText(plan: { title: string; notes: string | null; meals: readonly string[]; foods: readonly string[] }): string {
  return foodSearchText([plan.title, plan.notes ?? "", ...new Set([...plan.meals, ...plan.foods])].join(" "));
}

export function filterPlans<T extends { searchText: string }>(plans: readonly T[], query: string): T[] {
  return plans.filter((plan) => matchesFoodQuery(plan.searchText, query));
}
