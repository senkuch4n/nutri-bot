// Lo que comparten el lienzo HTML (canvas-blocks.tsx) y el PDF (pdf-blocks.tsx) para el diseño formal: medidas en pt y qué
// dice cada renglón. Puro: acá se decide el texto; cada renderer solo lo dibuja.
import { computeWeeklyTotals, formatDecimalEs, formatMacroAmount, WEEKDAYS } from "@nutri-bot/core";
import { formatIssueDate, type MealsBlock, type PatientDataBlock } from "@nutri-bot/core/document-design";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { planItemLabel, planItemQuantityText, planRecipeDetailText } from "@/lib/plan-pdf-text";
import { mealGroups, type MealGroup } from "./meals-layout";
import type { PlanPatientData } from "./types";

export const FORMAL = {
  ink: "#111111",
  soft: "#444444",
  nameSize: 23,
  planSize: 12,
  sideSize: 10,
  logoHeight: 34,
  /** Los títulos de sección, sobre el tamaño del cuerpo. */
  headExtra: 2,
  sectionGap: 17,
  /** Columnas de las comidas: nombre y cantidad (más ancha si hay medidas caseras). */
  mealColumn: 104,
  quantityColumn: 58,
  measureColumn: 112,
  /** Columnas de la semana: día y nombre de la comida. */
  dayColumn: 86,
  dayMealColumn: 76,
} as const;

export type DataRow = { label: string; value: string };

/** Las dos columnas de «Datos», ya sin lo que no está cargado. Vacío = no hay nada para mostrar. */
export function patientDataColumns(
  block: Pick<PatientDataBlock, "showPatient" | "showMacros">,
  input: { meals: MealView[]; patientData?: PlanPatientData },
  timeZone: string,
): DataRow[][] {
  const d = block.showPatient ? input.patientData : undefined;
  const weekly = computeWeeklyTotals(input.meals);
  // Sin alimentos cargados no hay energía para informar (nunca «0 kcal»).
  const macros = block.showMacros && input.meals.some((m) => m.items.some((i) => i.macros)) ? (weekly.isWeekly ? weekly.weeklyAverage : weekly.days.MON.macros) : null;
  const patient: (DataRow | null)[] = [
    d?.ageYears != null ? { label: "Edad", value: d.ageYears === 1 ? "1 año" : `${d.ageYears} años` } : null,
    d?.weightKg != null ? { label: "Peso", value: `${formatDecimalEs(d.weightKg, 1)} kg` } : null,
    d?.heightCm != null ? { label: "Altura", value: `${formatDecimalEs(d.heightCm / 100, 2)} m` } : null,
    d?.nextAppointment ? { label: "Próximo control", value: formatIssueDate(d.nextAppointment, "long", timeZone) } : null,
  ];
  const nutrition: DataRow[] = macros
    ? [
        { label: "Energía", value: `${formatMacroAmount(macros.kcal, "kcal")} por día` },
        { label: "Proteínas", value: formatMacroAmount(macros.protein, "g") },
        { label: "Carbohidratos", value: formatMacroAmount(macros.carbs, "g") },
        { label: "Grasas", value: formatMacroAmount(macros.fat, "g") },
      ]
    : [];
  return [patient.filter((r): r is DataRow => r !== null), nutrition].filter((column) => column.length > 0);
}

type Shown = Pick<MealsBlock, "showNotes" | "showQuantities">;

/** Un plan igual todos los días: una fila por comida, un renglón por alimento. */
export type FormalItem = { id: string; name: string; quantity: string; details: string[] };
/** Un plan semanal: una fila por día, un renglón por comida. */
export type FormalDay = { id: string; label: string; meals: { id: string; name: string; text: string }[] };
export type FormalMeals =
  | { kind: "daily"; quantityColumn: number; meals: { id: string; name: string; isOptions: boolean; items: FormalItem[] }[] }
  | { kind: "weekly"; days: FormalDay[] };

function formalItem(item: MealItemView, block: Shown): FormalItem {
  const notes = block.showNotes ? item.notes?.trim() : null;
  return {
    id: item.id,
    name: item.recipe ? item.recipe.name : planItemLabel(item),
    quantity: !item.recipe && block.showQuantities ? planItemQuantityText(item) : "",
    details: [item.recipe ? planRecipeDetailText(item.recipe) : null, notes].filter((s): s is string => Boolean(s)),
  };
}

/** Va entre paréntesis: «1½ tazas (270 g) · Fuente: X» → «1½ tazas, 270 g, Fuente: X». */
const flat = (text: string) => text.replace(/\s*\(([^)]*)\)/g, ", $1").replaceAll(" · ", ", ").replace(/(\d) g\b/g, "$1\u00a0g");

/** «Avena (40 g), Leche (1½ tazas, 270 g)»; las opciones, «Elegí una: Yogur (125 g) o Almendras (15 g)». */
export function mealLine(items: readonly MealItemView[], isOptions: boolean, block: Shown): string {
  const parts = items.map((i) => {
    const { name, quantity, details } = formalItem(i, block);
    const inside = [quantity, ...details].filter(Boolean).map(flat).join(", ");
    return inside ? `${name} (${inside})` : name;
  });
  return isOptions ? `Elegí una: ${parts.join(" o ")}` : parts.join(", ");
}

export function formalMeals(meals: readonly MealView[], block: Shown): FormalMeals {
  const groups = mealGroups(meals).filter((g) => g.days || g.meal.items.length > 0);
  if (!meals.some((m) => m.mode === "PER_DAY")) {
    return {
      kind: "daily",
      quantityColumn: meals.some((m) => m.items.some((i) => i.measure && !i.recipe)) ? FORMAL.measureColumn : FORMAL.quantityColumn,
      meals: groups.map(({ meal }) => ({ id: meal.id, name: meal.name, isOptions: meal.isOptions, items: meal.items.map((i) => formalItem(i, block)) })),
    };
  }
  const row = (g: MealGroup, items: readonly MealItemView[]) => ({ id: g.meal.id, name: g.meal.name, text: mealLine(items, g.meal.isOptions, block) });
  const same = groups.filter((g) => !g.days).map((g) => row(g, g.meal.items));
  const days = WEEKDAYS.flatMap((day) => {
    const found = groups.flatMap((g) => {
      const d = g.days?.find((x) => x.day === day);
      return d ? [{ label: d.label, row: row(g, d.items) }] : [];
    });
    return found.length ? [{ id: day as string, label: found[0]!.label, meals: found.map((f) => f.row) }] : [];
  });
  return { kind: "weekly", days: [...(same.length ? [{ id: "every-day", label: "Todos los días", meals: same }] : []), ...days] };
}

/** Los renglones de un texto del plan: los que empiezan con guion, viñeta o asterisco son de lista. */
export function bodyLines(body: string): { bullet: boolean; text: string }[] {
  return body
    .split("\n")
    .map((line) => {
      const m = /^\s*[-–•*]\s+(.*)$/.exec(line);
      return m ? { bullet: true, text: m[1]!.trim() } : { bullet: false, text: line.trimEnd() };
    });
}
