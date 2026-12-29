// El diseño de Numa (formal): qué dice la hoja, en el PDF y en el lienzo. Reemplaza a los tests del PDF anterior (plan-pdf).
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("server-only", () => ({}));
import { NUMA_PLAN_DESIGN, type DocumentDesignV1 } from "@nutri-bot/core/document-design";
import { CanvasStaticPage, canvasContext } from "@/components/document-designer/canvas-blocks";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { bodyLines } from "./formal-layout";
import { DesignedPlanDocument, renderDesignedPlanPdf } from "./render-plan-design";
import { SAMPLE_LONG_PLAN_INPUT } from "./sample-plan";
import { BRANDING, ISSUED_AT, texts } from "./test-helpers.test-data";
import type { DesignedPlanPdfInput } from "./types";

const macros = (kcal: number) => ({ kcal, protein: 10, carbs: 20, fat: 5, fiber: 1 });
let seq = 0;
const item = (name: string, weekday: MealItemView["weekday"], over: Partial<MealItemView> = {}): MealItemView => ({
  id: `i${++seq}`, foodId: null, foodName: name, customLabel: null, quantityGrams: "100", notes: null, macros: macros(100), kcalBreakdown: null, weekday, ...over,
});
const meal = (name: string, mode: MealView["mode"], items: MealItemView[], isOptions = false): MealView => ({ id: `m${++seq}`, name, mode, isOptions, items });
const recipe = (name: string, sourceName: string | null, weekday: MealItemView["weekday"]) =>
  item("", weekday, {
    foodName: null, quantityGrams: null,
    recipe: { id: `r${++seq}`, name, status: "PUBLISHED", type: "BREAKFAST", portions: 1, portionHousehold: "2 panqueques", photoId: null, sourceName, macrosIncomplete: false },
  });
const cup = (weekday: MealItemView["weekday"]) => item("Arroz", weekday, { quantityGrams: "270", measure: { qty: 1.5, name: "taza", plural: "tazas", gramsPerUnit: 180 } });

const input = (meals: MealView[], over: Partial<DesignedPlanPdfInput> = {}): DesignedPlanPdfInput => ({
  planTitle: "Plan verano", planNotes: null, patientName: "Paciente (TEST)", meals, issuedAt: ISSUED_AT, ...over,
});
const design = NUMA_PLAN_DESIGN as DocumentDesignV1;
const pdf = (i: DesignedPlanPdfInput, branding = BRANDING) => texts(DesignedPlanDocument({ design, input: i, branding, assets: new Map() })).filter(Boolean).map((t) => t.replaceAll("\u00a0", " "));
const canvas = (i: DesignedPlanPdfInput) =>
  renderToStaticMarkup(
    <CanvasStaticPage ctx={canvasContext({ design, input: i, issuedAt: ISSUED_AT, branding: { ...BRANDING, hasLogo: false, hasSignature: false }, assets: new Map(), scale: 1 })} />,
  );
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replaceAll("\u00a0", " ");

const DATA = { ageYears: 31, weightKg: 68.4, heightCm: 165, nextAppointment: new Date("2027-01-26T13:00:00Z") };

describe("diseño de Numa", () => {
  it("arriba: paciente, plan, profesional con matrícula y fecha; en «Datos», la ficha y los macros", () => {
    const out = pdf(input([meal("Desayuno", "EVERY_DAY", [item("Avena", null)])], { patientData: DATA }));
    expect(out.slice(0, 5)).toEqual(["Paciente (TEST)", "Plan verano", "Lic. Laura Gómez", "M.N. 00000", "27 de noviembre de 2026"]);
    expect(out).toEqual(expect.arrayContaining([
      "Edad: 31 años", "Peso: 68,4 kg", "Altura: 1,65 m", "Próximo control: 26 de enero de 2027",
      "Energía: 100 kcal por día", "Proteínas: 10 g", "Carbohidratos: 20 g", "Grasas: 5 g",
    ]));
    expect(out.at(-1)).toBe("Lic. Laura Gómez, M.N. 00000");
  });

  it("lo que no está cargado no aparece; sin nada, tampoco el título «Datos»", () => {
    const out = pdf(input([], { patientData: { ageYears: null, weightKg: 70, heightCm: null, nextAppointment: null } }));
    expect(out).toContain("Peso: 70 kg");
    for (const label of ["Edad", "Altura", "Próximo control", "Energía"]) expect(out.some((t) => t.startsWith(label))).toBe(false);
    const empty = pdf(input([meal("Desayuno", "EVERY_DAY", [])]));
    for (const head of ["Datos", "Plan de comidas", "Desayuno", "Notas"]) expect(empty).not.toContain(head);
  });

  it("plan igual todos los días: un renglón por alimento, con cantidad, receta, notas y opciones", () => {
    const out = pdf(input([
      meal("Desayuno", "EVERY_DAY", [cup(null), recipe("Panqueques", "Nutriarte", null)]),
      meal("Colación", "EVERY_DAY", [item("Yogur", null), item("Nueces", null, { notes: "Sin sal" })], true),
    ]));
    for (const t of ["1½ tazas (270 g)", "Arroz", "Panqueques", "1 porción (2 panqueques) · Fuente: Nutriarte", "100 g", "Sin sal"]) expect(out).toContain(t);
    expect(out.indexOf("Elegí una:")).toBeGreaterThan(out.indexOf("Colación"));
    expect(out.indexOf("Elegí una:")).toBeLessThan(out.indexOf("Yogur"));
  });

  it("plan semanal: primero lo de todos los días y después cada día con sus comidas", () => {
    const i = input([
      meal("Desayuno", "PER_DAY", [cup("MON"), recipe("Budín", null, "TUE"), item("Té", "TUE", { quantityGrams: null })]),
      meal("Colaciones", "EVERY_DAY", [item("Manzana", null, { macros: macros(80) }), item("Fruta", null, { macros: null })], true),
      meal("Cena", "PER_DAY", []),
    ]);
    const out = pdf(i);
    const from = out.indexOf("Plan de comidas");
    expect(out.slice(from, from + 10)).toEqual([
      "Plan de comidas",
      "Todos los días", "Colaciones", "Elegí una: Manzana (100 g) o Fruta (100 g)",
      "Lunes", "Desayuno", "Arroz (1½ tazas, 270 g)",
      "Martes", "Desayuno", "Budín (1 porción, 2 panqueques), Té",
    ]);
    expect(out).not.toContain("Miércoles");
    expect(out).not.toContain("Cena");
    // Lunes 100 + 80 y martes 200 + 80: promedio 230.
    expect(out).toContain("Energía: 230 kcal por día");
  });

  it("textos del plan y notas con su título; las listas, con viñetas", () => {
    const out = pdf(input([], { sections: [{ title: "Recomendaciones", body: "- Agua\n- Caminar\nDormir bien" }], planNotes: "Traer estudios" }));
    const from = out.indexOf("Recomendaciones");
    expect(out.slice(from, from + 8)).toEqual(["Recomendaciones", "•", "Agua", "•", "Caminar", "Dormir bien", "Notas", "Traer estudios"]);
    expect(bodyLines("5-6 vasos")).toEqual([{ bullet: false, text: "5-6 vasos" }]);
  });

  it("no usa el color de Ajustes; el texto del pie de Ajustes sí", () => {
    const i = input([meal("Desayuno", "EVERY_DAY", [item("Avena", null)])], { patientData: DATA });
    expect(canvas(i)).not.toContain(BRANDING.accentColor!);
    expect(pdf(i, { ...BRANDING, footerText: "Consultorio Sur" }).at(-1)).toBe("Consultorio Sur");
  });

  it("la hoja de Plantillas dice lo mismo que el PDF", () => {
    const i = input([meal("Almuerzo", "PER_DAY", [cup("MON"), item("Pollo", "FRI")])], { patientData: DATA, sections: [{ title: "Recomendaciones", body: "- Agua" }] });
    const out = plain(canvas(i));
    for (const t of pdf(i)) expect(out).toContain(t);
  });

  it("un plan muy largo sale completo en varias hojas", async () => {
    const buffer = await renderDesignedPlanPdf(design, { ...SAMPLE_LONG_PLAN_INPUT, issuedAt: ISSUED_AT }, BRANDING, new Map());
    expect(buffer.toString("latin1").match(/\/Type \/Page\b(?!s)/g)!.length).toBeGreaterThan(3);
  }, 60_000);
});
