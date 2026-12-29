// El editor de comidas del plan del paciente (HTML estático, sin DOM ni base). Fija lo que muestra: la plantilla tiene su
// propia composición y comparte piezas con este.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Weekday } from "@nutri-bot/core";

vi.mock("@/app/(panel)/weekly-menu-actions", () => ({}));
vi.mock("@/app/(panel)/recipe-picker-actions", () => ({}));
vi.mock("@/app/(panel)/food-measure-actions", () => ({}));
vi.mock("@/components/confirm", () => ({ useConfirm: () => async () => true }));

import { MealsEditor, type MealItemView, type MealView } from "./meals-editor";
import type { DaySelection } from "./weekly-menu/day-selector";

const item = (id: string, foodName: string | null, kcal: number | null, weekday: Weekday | null = null, extra: Partial<MealItemView> = {}): MealItemView => ({
  id, foodId: foodName ? id : null, foodName, customLabel: null, quantityGrams: kcal === null ? null : "100", notes: null,
  macros: kcal === null ? null : { kcal, protein: 1, carbs: 2, fat: 3, fiber: 4 }, kcalBreakdown: null, weekday, ...extra,
});
const DAY: MealView[] = [
  { id: "d", name: "Desayuno", mode: "EVERY_DAY", isOptions: false, items: [item("te", "Té", 10), item("nota", null, null, null, { customLabel: "Una fruta" })] },
  { id: "m", name: "Merienda", mode: "EVERY_DAY", isOptions: true, items: [item("a", "Pan", 100), item("b", "Yogur", 200)] },
];
const WEEK: MealView[] = [
  ...DAY,
  { id: "c", name: "Cena", mode: "PER_DAY", isOptions: false, items: [item("x", "Sopa", 300, "MON"), item("y", "Pollo", 400, "WED")] },
];
const action = async () => {};
const html = (meals: MealView[], initialDay: DaySelection = "MON") => renderToStaticMarkup(
  <MealsEditor
    ownerId="p1" ownerField="planId" kind="plan" meals={meals} foods={[]} showMacros target={null} targetMissingHref="/pacientes/1"
    addMealAction={action} deleteMealAction={action} addItemAction={action} deleteItemAction={action} initialDay={initialDay}
  />,
);
const text = (markup: string) => markup.replace(/<[^>]+>/g, "|").replace(/&nbsp;| /g, " ").replace(/\|[|\s]*/g, "|");

describe("MealsEditor de un plan", () => {
  it("un día: totales, tarjetas con sus alimentos, y los formularios a la vista", () => {
    const markup = html(DAY);
    const t = text(markup);
    expect(t).toMatch(/^\|Total del día\|/);
    expect(t).toContain("|Calculá el requerimiento para ver cuánto falta. |Ir a la consulta|");
    expect(t).toContain("|Desayuno|10 kcal|Té|10 kcal · P 1 g · C 2 g · G 3 g · Fibra 4 g|100|g|Quitar|Una fruta|Quitar|Agregar receta|Agregar alimento|");
    expect(t).toContain("|Merienda|Elegí una|Opciones: 100 a 200 kcal|Suma al día el promedio: 150 kcal|");
    expect(t).toContain("|Nueva comida|Agregar comida|");
    expect(markup).toContain('<section id="meal-d" aria-label="Desayuno" class="scroll-mt-6 md:scroll-mt-72 lg:scroll-mt-60"><div class="rounded-xl bg-card text-card-foreground shadow-card');
    expect(markup).toMatch(/<p id="[^"]+" class="break-words text-sm font-medium">Una fruta<\/p>/);
    expect(markup.match(/name="planId" value="p1"/g)).toHaveLength(3 + 1 + 2 + 1);
    expect(t).not.toContain("Copiar este día a…");
  });

  it("un texto largo se pliega con «Ver completo»", () => {
    const markup = html([{ ...DAY[0]!, items: [item("l", null, null, null, { customLabel: "x".repeat(121) })] }]);
    expect(markup).toContain('class="break-words text-sm font-medium line-clamp-2"');
    expect(text(markup)).toContain("|Ver completo|");
  });

  it("una semana: el selector, el día elegido y copiarlo", () => {
    const markup = html(WEEK, "WED");
    const t = text(markup);
    expect(t).toMatch(/^\|Semana\|Lun\|Mar\|Mié\|Jue\|Vie\|Sáb\|Dom\|Miércoles\|/);
    expect(markup).toMatch(/aria-checked="true"[^>]*aria-label="Miércoles"/);
    expect(markup).toContain('aria-label="Martes, sin cargar"');
    expect(t).toContain("|Copiar este día a…|");
    expect(t).toContain("|Cena · Miércoles|400 kcal|Pollo|");
    expect(t).not.toContain("|Sopa|");
    expect(t).toContain("|Desayuno|Todos los días|Los cambios valen para todos los días|");
  });

  it("un día sin cargar ofrece copiar otro, y Semana muestra el resumen", () => {
    expect(text(html(WEEK, "TUE"))).toContain("|El martes todavía no tiene comidas.|Copiar otro día acá|");
    const week = text(html(WEEK, "WEEK"));
    expect(week).toContain("|Promedio diario de la semana|");
    expect(week).toContain("|Comida|Lun|");
    expect(week).not.toContain("|Nueva comida|");
  });

  it("sin comidas invita a agregar la primera; sin cantidades lo dice en vez de mostrar ceros", () => {
    expect(text(html([]))).toContain("|Todavía no hay comidas|Agregá la primera (por ejemplo, Desayuno) con el formulario de abajo.|");
    const t = text(html([{ ...DAY[0]!, items: [item("l", null, null, null, { customLabel: "Mate" })] }]));
    expect(t).toMatch(/^\|Plan sin cantidades: los macros aparecen/);
  });
});
