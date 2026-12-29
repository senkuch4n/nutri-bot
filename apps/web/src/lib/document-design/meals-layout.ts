// Lo que comparten el lienzo HTML (canvas-blocks.tsx) y el PDF (pdf-blocks.tsx) para dibujar «Comidas del plan» en sus
// formas: medidas en pt, colores que salen del acento y cómo se reparten comidas y días. Puro.
import { WEEKDAYS, WEEKDAY_LABELS, computeWeeklyTotals, itemsForDay, type Weekday } from "@nutri-bot/core";
import type { MealsLayout } from "@nutri-bot/core/document-design";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { compositeOver, contrastRatio } from "@/lib/contrast";
import { pdfColors } from "@/lib/pdf-theme";

export const MEALS_LAYOUT_LABEL: Record<MealsLayout, string> = { list: "Lista", editorial: "Editorial", cards: "Tarjetas", week: "Semana", formal: "Formal" };

export const MEALS_PT = {
  /** Editorial: columna del nombre de la comida. */
  nameColumn: 124,
  /** Semana: columna del nombre de la comida. */
  weekNameColumn: 62,
  cardGap: 8,
  cardRadius: 9,
  cardPadding: 12,
} as const;

const AA = 4.5;

/** El acento, oscurecido lo justo para leerse sobre `background`. */
function readableAccent(accent: string, background: string): string {
  for (let share = 1; share > 0; share -= 0.05) {
    const ink = compositeOver(accent, share, pdfColors.text);
    if (contrastRatio(ink, background) >= AA) return ink;
  }
  return pdfColors.text;
}

/** Colores de las comidas a partir del acento: fondo suave, texto legible sobre él y texto sobre el acento pleno. */
export function mealsPalette(accent: string) {
  const tint = compositeOver(accent, 0.09, "#FFFFFF");
  return {
    tint,
    line: compositeOver(accent, 0.28, "#FFFFFF"),
    ink: readableAccent(accent, tint),
    onAccent: contrastRatio("#FFFFFF", accent) >= AA ? "#FFFFFF" : pdfColors.text,
  };
}

export type MealDay = { day: Weekday; label: string; items: MealItemView[] };
export type MealGroup = {
  meal: MealView;
  /** Días con algo cargado, o null si la comida es igual todos los días. */
  days: MealDay[] | null;
  /** «Todos los días», «Elegí una»: lo que hay que saber antes de leer los alimentos. */
  hints: string[];
};

/** Comidas en el orden en que se imprimen: en un plan semanal, primero las iguales todos los días. */
export function mealGroups(meals: readonly MealView[]): MealGroup[] {
  const weekly = meals.some((m) => m.mode === "PER_DAY");
  const whole = meals.filter((m) => m.mode === "EVERY_DAY").map((meal) => ({ meal, days: null, hints: [...(weekly ? ["Todos los días"] : []), ...(meal.isOptions ? ["Elegí una"] : [])] }));
  const perDay = meals
    .filter((m) => m.mode === "PER_DAY")
    .map((meal) => ({
      meal,
      days: WEEKDAYS.map((day) => ({ day, label: WEEKDAY_LABELS[day].long, items: itemsForDay(meal, day) })).filter((d) => d.items.length > 0),
      hints: meal.isOptions ? ["Elegí una"] : [],
    }))
    .filter((g) => g.days.length > 0);
  return [...whole, ...perDay];
}

/** Columnas de la semana: los días que tiene alguna comida. Vacío = el plan es igual todos los días. */
export function weekColumns(groups: readonly MealGroup[]): Weekday[] {
  return WEEKDAYS.filter((day) => groups.some((g) => g.days?.some((d) => d.day === day)));
}

/** De a dos, para las tarjetas de los días. */
export function pairs<T>(list: readonly T[]): T[][] {
  return Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => list.slice(i * 2, i * 2 + 2));
}

export function mealsTotals(meals: readonly MealView[]) {
  const weekly = computeWeeklyTotals(meals);
  return weekly.isWeekly
    ? { label: "Promedio diario", macros: weekly.weeklyAverage }
    : { label: "Total del plan", macros: weekly.days.MON.macros };
}
