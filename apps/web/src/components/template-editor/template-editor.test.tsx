// La plantilla abierta (HTML estático, sin DOM ni base).
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { TemplateImportHint, Weekday } from "@nutri-bot/core";

vi.mock("@/app/(panel)/weekly-menu-actions", () => ({}));
vi.mock("@/app/(panel)/recipe-picker-actions", () => ({}));
vi.mock("@/app/(panel)/food-measure-actions", () => ({}));
vi.mock("@/app/(panel)/plan-section-actions", () => ({}));
vi.mock("@/app/(panel)/plantillas/import-actions", () => ({}));
vi.mock("@/app/(panel)/plantillas/actions", () => ({
  updateTemplateAction: async () => ({ ok: true }), deleteTemplateAction: async () => {}, addTemplateMealAction: async () => {},
  deleteTemplateMealAction: async () => {}, addTemplateMealItemAction: async () => {}, deleteTemplateMealItemAction: async () => {},
}));
vi.mock("@/components/confirm", () => ({ useConfirm: () => async () => true }));

import { templateMeals, templateShape } from "@/app/(panel)/plantillas/template-view";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { TooltipProvider } from "@/components/primitives/tooltip";
import type { DaySelection } from "@/components/weekly-menu/day-selector";
import { addMealFromForm } from "./add-meal-dialog";
import { TemplateEditor } from "./template-editor";

const item = (id: string, foodName: string | null, kcal: number | null, weekday: Weekday | null = null, extra: Partial<MealItemView> = {}): MealItemView => ({
  id, foodId: foodName ? id : null, foodName, customLabel: null, quantityGrams: kcal === null ? null : "150", notes: null,
  macros: kcal === null ? null : { kcal, protein: 10.4, carbs: 20, fat: 3, fiber: 4 }, kcalBreakdown: null, weekday, ...extra,
});
const free = (id: string, customLabel: string, weekday: Weekday | null = null) => item(id, null, null, weekday, { customLabel });
const meal = (id: string, name: string, items: MealItemView[], extra: Partial<MealView> = {}): MealView => ({
  id, name, mode: "EVERY_DAY", isOptions: false, items, ...extra,
});
const recipe = { id: "r", name: "Tarta", status: "PUBLISHED", type: null, portions: 1.5, portionHousehold: "1 porción mediana", photoId: null, sourceName: null, macrosIncomplete: false } as const;
const DAY = [
  meal("d", "Desayuno", [item("te", "Té", 10.4, null, { notes: "Sin azúcar" }), free("nota", "Una fruta")]),
  meal("c", "Cena", [
    item("p", "Pan", 100, null, { measure: { qty: 2, name: "rebanada", plural: "rebanadas", gramsPerUnit: 25 }, quantityGrams: "50" }),
    item("t", null, 300, null, { foodName: null, quantityGrams: null, recipe }),
  ]),
];
const WEEK = [
  ...DAY,
  meal("a", "Almuerzo", [item("x", "Sopa", 300, "MON"), item("y", "Pollo", 400, "WED")], { mode: "PER_DAY" }),
];

function html(meals: MealView[], { day = "MON", draft = false, hints = [], notes = null, sections = [] }: {
  day?: DaySelection; draft?: boolean; hints?: TemplateImportHint[]; notes?: string | null; sections?: { id: string; title: string; body: string }[];
} = {}) {
  return renderToStaticMarkup(
    <TooltipProvider>
      <TemplateEditor
        template={{ id: "t1", title: "Descenso gradual", notes, draft, imported: draft ? "Importada de PDF · sin revisar" : null, edited: "Editada el 25 dic" }}
        shape={templateShape(draft ? "DRAFT" : "PUBLISHED", meals)}
        meals={meals} foods={[]} measures={{}} sections={sections} hints={hints} initialDay={day}
      />
    </TooltipProvider>,
  );
}
const text = (markup: string) => markup.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "|").replace(/&nbsp;|\u00a0/g, " ").replace(/\|[|\s]*/g, "|");
const surface = (markup: string) => /<section aria-label="Descenso gradual"[\s\S]*?<\/section>/.exec(markup)?.[0] ?? "";
const section = (markup: string, label: string) => new RegExp(`<section [^>]*aria-label="${label}"[\\s\\S]*?</section>`).exec(markup)?.[0] ?? "";

describe("TemplateEditor", () => {
  it("la superficie muestra la plantilla: cuántas comidas, su pila, el título y las kcal", () => {
    const s = surface(html(DAY));
    expect(s).toMatch(/<h1[^>]*>Descenso gradual<\/h1>/);
    expect(text(s)).toMatch(/\|2 comidas\|Desayuno\|10\|Cena\|400\|Descenso gradual\|/);
    expect(text(s)).toContain("|410|kcal por día|Suma parcial|");
  });

  it("al lado: volver, notas, macros con fibra y cuándo se editó", () => {
    const markup = html(DAY, { notes: "Para arrancar" });
    expect(markup).toMatch(/<a [^>]*href="\/plantillas"[^>]*>[\s\S]*?Plantillas<\/a>/);
    expect(text(markup)).toContain("|Para arrancar|Proteínas 31 g · Carbohidratos 60 g · Grasas 9 g · Fibra 12 g|Editada el 25 dic|");
    expect(markup).toContain('aria-label="Más opciones de la plantilla"');
  });

  it("cada comida con sus alimentos, cantidades y kcal; lo que no tiene kcal lo dice", () => {
    const markup = html(DAY);
    const breakfast = section(markup, "Desayuno");
    expect(text(breakfast)).toMatch(/\|Desayuno\|10\|kcal\|Un ítem no tiene kcal\.\|Té\|Sin azúcar\|150 g\|10 kcal\|Una fruta\|sin kcal\|Agregar receta\|Agregar alimento\|/);
    expect(breakfast).toContain('aria-label="Más acciones de Desayuno"');
    expect(breakfast).toContain('aria-label="Quitar Té de Desayuno"');
    expect(breakfast.match(/name="templateId" value="t1"/g)).toHaveLength(2);
    // El formulario de alimento se abre al pedirlo.
    expect(breakfast).toMatch(/<button[^>]*aria-expanded="false"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Agregar alimento<\/button>/);
    expect(breakfast).not.toContain('name="customLabel"');
  });

  it("las cantidades se editan ahí mismo: medida casera y porciones de receta", () => {
    const dinner = section(html(DAY), "Cena");
    expect(dinner).toMatch(/role="group" aria-label="[^"]*Pan[^"]*"/);
    expect(text(dinner)).toContain("|2|rebanadas|50 g|100 kcal|");
    expect(dinner).toContain('aria-label="Porciones de Tarta"');
    expect(text(dinner)).toContain("|Tarta|Receta · 1 porción = 1 porción mediana|1½ porciones|300 kcal|");
  });

  it("para elegir una: el rango, y con cuánto suma al día", () => {
    const markup = html([meal("m", "Merienda", [item("a", "Pan", 100), item("b", "Yogur", 200), free("c", "Fruta")], { isOptions: true })]);
    expect(text(section(markup, "Merienda"))).toContain("|100 a 200|kcal|Elegí una. Al día suma el promedio: 150 kcal. Un ítem no tiene kcal.|");
    expect(text(surface(markup))).toContain("|150|kcal en promedio|");
  });

  it("una semana: el día elegido en la superficie, en el selector y en las comidas", () => {
    const markup = html(WEEK, { day: "WED" });
    const s = surface(markup);
    expect(text(s)).toContain("|810|kcal el miércoles, 760 en promedio|");
    expect(s).toMatch(/data-selected="true"[\s\S]*?Mié/);
    expect(s.match(/data-selected=/g)).toHaveLength(7);
    // El dibujo es aria-hidden: elegir con teclado o lector de pantalla es cosa del selector.
    expect(s).not.toMatch(/<button|<a |tabindex/);
    expect(markup).toMatch(/aria-checked="true"[^>]*aria-label="Miércoles"/);
    expect(markup).toContain('aria-label="Martes, sin cargar"');
    expect(text(markup)).toContain("|Miércoles: Proteínas 42 g ·");
    expect(text(section(markup, "Almuerzo del miércoles"))).toMatch(/\|Almuerzo\|400\|kcal\|Pollo\|/);
    expect(text(section(markup, "Desayuno"))).toContain("|Igual todos los días.");
    expect(text(markup)).toContain("|Copiar este día a…|");
    expect(text(markup)).not.toContain("|Sopa|");
  });

  it("un día sin cargar lo dice y ofrece copiar otro", () => {
    const markup = html(WEEK, { day: "TUE" });
    expect(text(markup)).toContain("|El martes todavía no tiene comidas.|Copiar otro día acá|");
    expect(text(markup)).not.toContain("Copiar este día a…");
    expect(text(surface(markup))).toContain("|Sin cargar el martes. 760 kcal por día en promedio|");
  });

  it("Semana: lo de todos los días una vez y cada día con lo suyo, su total y el promedio", () => {
    const markup = html(WEEK, { day: "WEEK" });
    const t = text(markup);
    expect(t).toContain("|Promedio de la semana: Proteínas 42 g ·");
    expect(t).toContain("|Todos los días|Desayuno|Té · Una fruta|Cena|Pan · Tarta|");
    expect(t).toContain("|Lunes|710|kcal|Almuerzo|Sopa|Martes|Sin cargar|Miércoles|810|kcal|Almuerzo|Pollo|");
    expect(t).not.toContain("Agregar comida");
    expect(text(surface(markup))).toContain("|760|kcal por día en promedio|");
  });

  it("sin cantidades no muestra ceros en ningún lado", () => {
    const empty = item("r", null, null, "MON", { foodName: null, quantityGrams: null, recipe: { ...recipe, macrosIncomplete: true } });
    for (const day of ["MON", "WEEK"] as const) {
      const t = text(html([meal("c", "Cena", [empty, free("l", "Ensalada", "MON")], { mode: "PER_DAY" })], { day }));
      expect(t).toContain("|Plantilla sin cantidades: los macros aparecen cuando agregás alimentos o recetas.|");
      expect(t).toContain("|Sin cantidades|");
      expect(t).not.toMatch(/\|0(\|| kcal)/);
      expect(t).not.toContain("Proteínas");
    }
  });

  it("una receta con todos los ingredientes sin contar queda sin kcal, no en 0", () => {
    const ingredients = [{ label: "Lo que haya", grams: null, noQuantity: false, food: null }];
    const raw = { ...recipe, yieldPortions: 2, photo: null, ingredients };
    const [meal] = templateMeals([{
      id: "c", name: "Cena", items: [{ id: "i", foodId: null, food: null, customLabel: null, quantityGrams: null, notes: null, portions: 1, recipe: raw }],
    }]);
    expect(meal!.items[0]).toMatchObject({ macros: null, recipe: { name: "Tarta", macrosIncomplete: true } });
    expect(text(section(html([meal!]), "Cena"))).toMatch(/\|Cena\|Sin kcal\|Tarta\|Receta · [^|]*Macros incompletos\|1 porción\|sin kcal\|/);
  });

  it("una receta con todo «c.n.» (a gusto) tampoco vale 0", () => {
    const ingredients = [{ label: "Lechuga", grams: null, noQuantity: true, food: null }];
    const raw = { ...recipe, yieldPortions: 1, photo: null, ingredients };
    const [meal] = templateMeals([{ id: "c", name: "Cena", items: [{ id: "i", foodId: null, food: null, customLabel: null, quantityGrams: null, notes: null, portions: 1, recipe: raw }] }]);
    expect(meal!.items[0]!.macros).toBeNull();
    expect(templateShape("PUBLISHED", [meal!])).toMatchObject({ kcal: null, missing: "QUANTITIES" });
    expect(text(html([meal!]))).not.toMatch(/\|0(\|| kcal)/);
  });

  describe("kcal de una receta según sus ingredientes", () => {
    const food = (kcalPer100: number) => ({
      name: "Alimento", group: "OTROS", kcalPer100, proteinPer100: 0, carbsPer100: 0, fatPer100: 0, fiberPer100: 0,
    });
    const toTaste = (withFood: boolean) => ({ label: "Sal", grams: null, noQuantity: true, food: withFood ? food(300) : null });
    const freeText = { label: "Lo que haya", grams: null, noQuantity: false, food: null };
    const counted = (kcalPer100: number) => ({ label: null, grams: 100, noQuantity: false, food: food(kcalPer100) });
    const shapeOf = (ingredients: ReturnType<typeof toTaste | typeof counted>[]) => {
      const meals = templateMeals([{
        id: "c", name: "Cena",
        items: [{
          id: "i", foodId: null, food: null, customLabel: null, quantityGrams: null, notes: null, portions: 1,
          recipe: { ...recipe, yieldPortions: 1, photo: null, ingredients },
        }],
      }]);
      const { kcal, partial } = templateShape("PUBLISHED", meals);
      return { item: meals[0]!.items[0]!.macros?.kcal ?? null, kcal, partial };
    };

    it.each([
      ["«c.n.» con alimento", [toTaste(true)], { item: null, kcal: null, partial: false }],
      ["«c.n.» y texto libre", [toTaste(false), freeText], { item: null, kcal: null, partial: false }],
      ["agua con gramos: 0 de verdad", [counted(0)], { item: 0, kcal: 0, partial: false }],
      ["contado y «c.n.»: lo contado, sin marca de parcial", [counted(200), toTaste(true)], { item: 200, kcal: 200, partial: false }],
    ])("%s", (_name, ingredients, expected) => {
      expect(shapeOf(ingredients)).toEqual(expected);
    });
  });

  it("la foto de la receta, solo si tiene", () => {
    const dinner = (photoId: string | null) => section(html([meal("c", "Cena", [item("t", null, 300, null, { foodName: null, quantityGrams: null, recipe: { ...recipe, photoId } })])]), "Cena");
    expect(dinner("f1")).toMatch(/<img[^>]*src="\/[^"]*f1[^"]*"/);
    expect(dinner("f1")).toMatch(/<img[^>]*alt=""/);
    expect(dinner(null)).not.toContain("<img");
    expect(dinner(null)).not.toContain("aspect-[4/3]");
  });

  it("sin comidas: invita a agregar la primera", () => {
    const markup = html([]);
    expect(text(markup)).toContain("|Todavía no tiene comidas|Empezá por la primera del día, por ejemplo Desayuno.|Agregar comida|");
    expect(text(surface(markup))).toContain("|Sin comidas|Descenso gradual|");
    expect(markup).not.toContain('role="radiogroup"');
  });

  it("borrador: publicar espera a que no queden líneas sin ubicar", () => {
    const hints: TemplateImportHint[] = [
      { id: "h1", kind: "UNPLACED", text: "1 copa de vino", page: 3 },
      { id: "h2", kind: "COVER_LINES_DROPPED", count: 2 },
    ];
    const markup = html(DAY, { draft: true, hints });
    expect(text(surface(markup))).toContain("|Borrador · 2 comidas|");
    expect(text(markup)).toContain("|Importada de PDF · sin revisar · Editada el 25 dic|");
    expect(text(markup)).toContain("|Quedan 1 línea sin ubicar|Publicar plantilla|1 copa de vino|pág. 3|Mover a…|Descartar|Avisos del importador (1)|");
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="[^"]+"[^>]*>Publicar plantilla/);
    expect(markup).toMatch(/<details open=""/);
    const ready = html(DAY, { draft: true, hints: hints.slice(1) });
    expect(ready).toMatch(/<button(?![^>]*disabled="")[^>]*>Publicar plantilla/);
    expect(html(DAY)).not.toContain("Publicar plantilla");
  });

  it("los textos del plan, y cómo agregar el primero", () => {
    expect(text(html(DAY))).toContain("|Textos del plan|Recomendaciones, porciones y reemplazos. Se copian al plan cuando aplicás la plantilla.|Agregar texto|");
    const markup = html(DAY, { sections: [{ id: "s", title: "Agua", body: "Dos litros\npor día" }] });
    expect(text(markup)).toContain("|Agua|Dos litros\npor día|");
    expect(markup).toContain('aria-label="Más opciones de «Agua»"');
  });
});

describe("addMealFromForm", () => {
  const form = (name: string) => {
    const data = new FormData();
    data.set("name", name);
    return data;
  };
  it("sin nombre (o solo espacios) no agrega nada y dice qué falta", async () => {
    const add = vi.fn(async () => {});
    expect(await addMealFromForm(form("   "), add)).toBe("Poné un nombre.");
    expect(await addMealFromForm(form(""), add)).toBe("Poné un nombre.");
    expect(add).not.toHaveBeenCalled();
  });
  it("con nombre la agrega", async () => {
    const add = vi.fn<(data: FormData) => Promise<void>>(async () => {});
    const data = form("Colación");
    expect(await addMealFromForm(data, add)).toBeNull();
    expect(add.mock.calls).toEqual([[data]]);
  });
});
