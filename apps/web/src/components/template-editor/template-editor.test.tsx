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
import { freeTextError } from "./add-to-meal";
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

function html(meals: MealView[], { day = "MON", mealId = null, draft = false, hints = [], notes = null, sections = [] }: {
  day?: DaySelection; mealId?: string | null; draft?: boolean; hints?: TemplateImportHint[]; notes?: string | null; sections?: { id: string; title: string; body: string }[];
} = {}) {
  return renderToStaticMarkup(
    <TooltipProvider>
      <TemplateEditor
        template={{ id: "t1", title: "Descenso gradual", notes, draft, imported: draft ? "Importada de PDF · sin revisar" : null, edited: "Editada el 25 dic" }}
        meals={meals} foods={[]} measures={{}} sections={sections} hints={hints} initialDay={day} initialMeal={mealId}
      />
    </TooltipProvider>,
  );
}
const text = (markup: string) => markup.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "|").replace(/&nbsp;|\u00a0/g, " ").replace(/\|[|\s]*/g, "|");
/** La franja: título, cifras y columnas. */
const band = (markup: string) => /<section aria-label="Descenso gradual"[\s\S]*?<\/section>/.exec(markup)?.[0] ?? "";
const section = (markup: string, label: string) => new RegExp(`<section [^>]*aria-label="${label}"[\\s\\S]*?</section>`).exec(markup)?.[0] ?? "";
const tabs = (markup: string) => [...markup.matchAll(/<button[^>]*role="tab"[^>]*>/g)].map(([tag]) => ({
  label: /aria-label="([^"]*)"/.exec(tag)?.[1], selected: tag.includes('aria-selected="true"'),
}));

describe("TemplateEditor", () => {
  it("la franja: el título, las kcal, los tres macros y una columna por comida", () => {
    const s = band(html(DAY));
    expect(s).toMatch(/<h1[^>]*>Descenso gradual<\/h1>/);
    expect(text(s)).toContain("|410|kcal por día, suma parcial|Proteínas|31|g|Carbohidratos|60|g|Grasas|9|g|");
    expect(tabs(s)).toEqual([
      { label: "Desayuno, 10 kcal, suma parcial, proteínas 10 g, carbohidratos 20 g, grasas 3 g", selected: true },
      { label: "Cena, 400 kcal, proteínas 21 g, carbohidratos 40 g, grasas 6 g", selected: false },
    ]);
    expect(s).toMatch(/<a [^>]*href="\/plantillas\?menu=t1"[^>]*>[\s\S]*?Plantillas<\/a>/);
    expect(s).toContain('aria-label="Más opciones de la plantilla"');
  });

  it("abajo, una comida por vez: la primera, o la de la dirección", () => {
    const first = html(DAY, { notes: "Para arrancar" });
    expect(section(first, "Desayuno")).not.toBe("");
    expect(section(first, "Cena")).toBe("");
    expect(text(first)).toContain("|Para arrancar|");
    expect(text(first)).toContain("|Fibra: 12 g por día · Editada el 25 dic|");
    const dinner = html(DAY, { mealId: "c" });
    expect(tabs(band(dinner)).map((tab) => tab.selected)).toEqual([false, true]);
    expect(section(dinner, "Cena")).not.toBe("");
    expect(section(dinner, "Desayuno")).toBe("");
    // Una comida que ya no está: la primera.
    expect(section(html(DAY, { mealId: "otra" }), "Desayuno")).not.toBe("");
  });

  it("un renglón es qué, cuánto y sus kcal; lo que se puede hacer está adentro, cerrado", () => {
    const breakfast = section(html(DAY), "Desayuno");
    expect(text(breakfast)).toMatch(/\|Desayuno\|Proteínas\|10\|g\|Carbohidratos\|20\|g\|Grasas\|3\|g\|Suma parcial: algo no tiene kcal\.\|/);
    expect(text(breakfast)).toContain("|Té|, |150 g, sin azúcar|, |10|kcal|, 100 % de la comida|");
    expect(text(breakfast)).toContain("|Una fruta|, |sin kcal|");
    // Su nombre y sus kcal ya están en la columna: acá no se repiten a la vista.
    expect(breakfast).toMatch(/<h2 class="sr-only">Desayuno<\/h2>/);
    expect(breakfast.match(/<button[^>]*aria-expanded="false"[^>]*aria-controls=/g)).toHaveLength(2);
    expect(breakfast.match(/<div id="[^"]*"[^>]*inert=""/g)).toHaveLength(2);
    expect(breakfast).toContain('aria-label="Quitar Té de Desayuno"');
    expect(text(breakfast)).toContain("|Proteínas| |10,4 g|Carbohidratos| |20 g|Grasas| |3 g|Fibra |4 g|".replaceAll("| |", " ").replace("Fibra |", "Fibra "));
    expect(breakfast).toContain('aria-label="Más acciones de Desayuno"');
    expect(breakfast.match(/name="templateId" value="t1"/g)).toHaveLength(2);
  });

  it("un solo «Agregar» por comida, con los formularios guardados hasta pedirlos", () => {
    const breakfast = section(html(DAY), "Desayuno");
    expect(breakfast.match(/>Agregar</g)).toHaveLength(1);
    expect(breakfast).toContain('aria-label="Agregar a Desayuno"');
    expect(breakfast).not.toContain('name="customLabel"');
  });

  it("las cantidades se editan en el renglón: medida casera y porciones de receta", () => {
    const dinner = section(html(DAY, { mealId: "c" }), "Cena");
    expect(text(dinner)).toContain("|Pan|, |2 rebanadas, 50 g|, |100|kcal|, 25 % de la comida|");
    expect(dinner).toMatch(/role="group" aria-label="[^"]*Pan[^"]*"/);
    expect(text(dinner)).toContain("|Tarta|, |1½ porciones, receta, 1 porción = 1 porción mediana|, |300|kcal|, 75 % de la comida|");
    expect(dinner).toContain('aria-label="Porciones de Tarta"');
  });

  it("para elegir una: la columna dice el rango y la comida, el promedio que suma", () => {
    const markup = html([meal("m", "Merienda", [item("a", "Pan", 100), item("b", "Yogur", 200), free("c", "Fruta")], { isOptions: true })]);
    expect(tabs(markup)[0]!.label).toContain("Merienda, elegí una de 3, de 100 a 200 kcal, 150 en promedio");
    expect(text(band(markup))).toContain("|100 a 200|");
    expect(text(band(markup))).toContain("|150|kcal en promedio|");
    expect(text(section(markup, "Merienda"))).toContain("|Elegí una. Al día suma el promedio, 150 kcal.|");
    // Con más columnas el rango no entra arriba: lo dice abajo.
    const many = html(["a", "b", "c", "d"].map((id) => meal(id, `Comida ${id}`, [item(`${id}1`, "Pan", 100), item(`${id}2`, "Yogur", 200)], { isOptions: true })));
    expect(text(section(many, "Comida a"))).toContain("|Elegí una, de 100 a 200 kcal. Al día suma el promedio.|");
    // Entre opciones la barra compara; no es una parte de la comida.
    expect(text(section(many, "Comida a"))).not.toContain("% de la comida");
  });

  it("una semana: las columnas son los días, y las comidas del elegido van abajo, en chico", () => {
    const markup = html(WEEK, { day: "WED" });
    const s = band(markup);
    expect(text(s)).toContain("|810|kcal el miércoles, 760 en promedio, suma parcial|");
    expect(tabs(s)).toHaveLength(7);
    expect(tabs(s)[1]).toEqual({ label: "Martes, sin cargar", selected: false });
    expect(tabs(s)[2]).toMatchObject({ label: expect.stringContaining("Miércoles, 810 kcal"), selected: true });
    const meals = tabs(markup.slice(markup.indexOf(s) + s.length));
    expect(meals.map((tab) => [tab.label!.split(",")[0], tab.selected])).toEqual([["Desayuno", true], ["Cena", false], ["Almuerzo", false]]);
    expect(text(section(markup, "Desayuno"))).toContain("|Igual todos los días. Suma parcial: algo no tiene kcal.|");
    expect(text(section(html(WEEK, { day: "WED", mealId: "a" }), "Almuerzo del miércoles"))).toMatch(/\|Almuerzo del miércoles\|Proteínas\|10\|g\|[\s\S]*\|Pollo\|, \|150 g\|, \|400\|kcal\|/);
    expect(text(markup)).toContain("|Copiar |este día |a…|");
    expect(text(markup)).toContain("|Ver la semana|");
    expect(text(markup)).not.toContain("|Sopa|");
  });

  it("los nombres de las comidas van enteros; en una columna angosta, sin las palabras de enlace", () => {
    const s = band(html([meal("a", "Colación de la mañana", [item("x", "Pera", 90)]), meal("b", "Colación de la noche", [])]));
    expect(text(s)).toContain("|Colación de la mañana|Colación mañana|");
    expect(text(s)).toContain("|Colación de la noche|Colación noche|");
    expect(s).not.toMatch(/truncate|line-clamp/);
  });

  it("el piso y el riel de la elegida son uno solo, y lo que se arrastra no llega al teclado ni al lector", () => {
    const s = band(html(DAY));
    expect(s.match(/<path/g)!.length - (s.match(/<svg[^>]*lucide[\s\S]*?<\/svg>/g) ?? []).join("").split("<path").length + 1).toBe(1);
    expect(s).toMatch(/<svg aria-hidden="true"[^>]*><path/);
    expect(s.match(/data-column="/g)).toHaveLength(2);
  });

  it("un día con todas las comidas vacías: cada una tiene su columna y se puede elegir", () => {
    const empty = [meal("d", "Desayuno", []), meal("a", "Almuerzo", []), meal("c", "Cena", [])];
    const markup = html(empty, { mealId: "a" });
    expect(tabs(band(markup))).toEqual([
      { label: "Desayuno, sin alimentos", selected: false },
      { label: "Almuerzo, sin alimentos", selected: true },
      { label: "Cena, sin alimentos", selected: false },
    ]);
  });

  it("una semana sin ningún día cargado: se llega a los siete días y a todas sus comidas", () => {
    const empty = [meal("d", "Desayuno", [], { mode: "PER_DAY" }), meal("c", "Cena", [], { mode: "PER_DAY" }), meal("o", "Colación", [item("p", "Pera", 90)])];
    const markup = html(empty, { day: "THU", mealId: "c" });
    expect(tabs(markup).map((tab) => tab.label!.split(",").slice(0, 2).join())).toEqual([
      "Lunes, sin cargar", "Martes, sin cargar", "Miércoles, sin cargar", "Jueves, sin cargar", "Viernes, sin cargar", "Sábado, sin cargar",
      "Domingo, sin cargar", "Desayuno, sin alimentos", "Cena, sin alimentos", "Colación, 90 kcal",
    ]);
    expect(text(section(markup, "Cena del jueves"))).toContain("|Agregar|");
  });

  it("la energía del alcohol no se reparte entre los tres macros", () => {
    const beer = { id: "b", name: "Cerveza", kcalPer100: 43.7, proteinPer100: 0.5, carbsPer100: 3.6, fatPer100: 0, fiberPer100: 0, alcoholPer100: 3.9 };
    const meals = templateMeals([{ id: "c", name: "Cena", items: [{ id: "i", foodId: "b", food: beer, customLabel: null, quantityGrams: 330, notes: null }] }]);
    const { protein, carbs, fat } = templateShape("PUBLISHED", meals).days[0]!.meals[0]!.shares!;
    expect(protein + carbs + fat).toBeCloseTo(16.4 / 43.7, 1);
    const markup = html(meals);
    expect(tabs(markup)[0]!.label).toBe("Cena, 144 kcal, proteínas 2 g, carbohidratos 12 g, grasas 0 g, alcohol 13 g");
    expect(text(section(markup, "Cena"))).toContain("|Grasas|0|g|Alcohol|13|g|");
    expect(html(DAY)).not.toMatch(/alcohol/i);
  });

  it("un día sin cargar lo dice, ofrece copiar otro y deja ver y agregar en sus comidas", () => {
    const markup = html(WEEK, { day: "TUE", mealId: "a" });
    expect(text(markup)).toContain("|El martes todavía no tiene comidas.|Copiar otro día acá|");
    expect(text(markup)).not.toContain("|Copiar |");
    expect(text(band(markup))).toContain("|Sin cargar el martes. 760 kcal por día en promedio|");
    expect(text(section(markup, "Almuerzo del martes"))).toContain("|Sin alimentos todavía|Agregar|");
  });

  it("la semana entera: lo de todos los días una vez, cada día con lo suyo y ninguna columna elegida", () => {
    const markup = html(WEEK, { day: "WEEK" });
    const t = text(markup);
    expect(tabs(band(markup)).some((tab) => tab.selected)).toBe(false);
    expect(text(band(markup))).toContain("|760|kcal por día en promedio, suma parcial|Proteínas|42|g|");
    expect(t).toContain("|Todos los días|Desayuno|Té · Una fruta|Cena|Pan · Tarta|");
    expect(t).toContain("|Lunes|710|kcal|Almuerzo|Sopa|Martes|Sin cargar|Miércoles|810|kcal|Almuerzo|Pollo|");
    expect(t).not.toContain("|Copiar |");
  });

  it("sin cantidades no muestra ceros en ningún lado", () => {
    const empty = item("r", null, null, "MON", { foodName: null, quantityGrams: null, recipe: { ...recipe, macrosIncomplete: true } });
    for (const day of ["MON", "WEEK"] as const) {
      const t = text(html([meal("c", "Cena", [empty, free("l", "Ensalada", "MON")], { mode: "PER_DAY" })], { day }));
      expect(t).toContain("|Plantilla sin cantidades: los macros aparecen cuando agregás alimentos o recetas.|");
      expect(t).toContain("|Sin cantidades|");
      expect(t).not.toMatch(/\|0(\|| kcal| g)/);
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
    expect(text(section(html([meal!]), "Cena"))).toMatch(/\|Tarta\|, \|1 porción, receta, [^|]*macros incompletos\|, \|sin kcal\|/);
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
    expect(text(markup)).toContain("|Armá el día|Cada comida que agregues levanta una columna.|Agregar comida|");
    expect(text(band(markup))).toContain("|Descenso gradual|Sin comidas|");
    expect(markup).not.toContain('role="tab');
  });

  it("borrador: publicar espera a que no queden líneas sin ubicar", () => {
    const hints: TemplateImportHint[] = [
      { id: "h1", kind: "UNPLACED", text: "1 copa de vino", page: 3 },
      { id: "h2", kind: "COVER_LINES_DROPPED", count: 2 },
    ];
    const markup = html([meal("c", "Cena", [free("l", "Ensalada")])], { draft: true, hints });
    expect(text(band(markup))).toContain("|Borrador, sin cantidades|");
    expect(text(markup)).toContain("|Importada de PDF · sin revisar · Editada el 25 dic|");
    expect(text(markup)).toContain("|Falta ubicar una línea|El PDF la trae, pero no dice en qué comida va.|Publicar|1 copa de vino|pág. 3|Ubicar|Descartar|1 aviso del importador|");
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="[^"]+"[^>]*>Publicar</);
    // Los avisos arrancan cerrados, con la cuenta a la vista; abiertos si alguno pide vincular una receta.
    expect(markup).toMatch(/<details(?![^>]*open)/);
    const suggestion: TemplateImportHint = { id: "h3", kind: "RECIPE_SUGGESTION", itemId: "l", label: "Tarta", recipeId: "r", recipeName: "Tarta" } as TemplateImportHint;
    expect(html(DAY, { draft: true, hints: [...hints, suggestion] })).toMatch(/<details[^>]*open=""/);
    const ready = html(DAY, { draft: true, hints: hints.slice(1) });
    expect(text(ready)).toContain("|Lista para publicar|");
    expect(ready).toMatch(/<button(?![^>]*disabled="")[^>]*>Publicar</);
    expect(html(DAY)).not.toContain(">Publicar<");
  });

  it("los textos del plan, y cómo agregar otro", () => {
    expect(text(html(DAY))).toContain("|Textos del plan|Agregar texto|");
    const markup = html(DAY, { sections: [{ id: "s", title: "Agua", body: "Dos litros\npor día" }] });
    expect(text(markup)).toContain("|Agua|Dos litros\npor día|");
    expect(markup).toContain('aria-label="Más opciones de «Agua»"');
  });
});

describe("freeTextError", () => {
  it("un texto en blanco se avisa en el campo", () => {
    const form = (text: string) => {
      const data = new FormData();
      data.set("customLabel", text);
      return data;
    };
    expect(freeTextError(form("   "))).toBe("Escribí el texto.");
    expect(freeTextError(new FormData())).toBe("Escribí el texto.");
    expect(freeTextError(form(" Fruta "))).toBeNull();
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
