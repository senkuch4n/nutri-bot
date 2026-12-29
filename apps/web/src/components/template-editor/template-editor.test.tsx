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

import { MenusContext } from "@/app/(panel)/plantillas/menus-context";
import { createSaves } from "@/app/(panel)/plantillas/save-tracker";
import { templateMeals, templateShape } from "@/app/(panel)/plantillas/template-view";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { TooltipProvider } from "@/components/primitives/tooltip";
import type { DaySelection } from "@/components/weekly-menu/day-selector";
import { freeTextError, gramsError } from "./add-food";
import { addMealNamed } from "./add-meal";
import { titleError } from "./menu-heading";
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

function html(meals: MealView[], { day = null, draft = false, hints = [], notes = null, sections = [] }: {
  day?: DaySelection | null; draft?: boolean; hints?: TemplateImportHint[]; notes?: string | null; sections?: { id: string; title: string; body: string }[];
} = {}) {
  return renderToStaticMarkup(
    <TooltipProvider>
      <MenusContext.Provider value={{ day, setDay: () => {}, done: () => {}, saves: createSaves({ tell: () => {}, hush: () => {} }) }}>
        <TemplateEditor
          template={{ id: "t1", title: "Descenso gradual", notes, draft, imported: draft ? "Importado de PDF · sin revisar" : null, edited: "Editado el 25 dic" }}
          meals={meals} foods={[]} measures={{}} sections={sections} hints={hints}
        />
      </MenusContext.Provider>
    </TooltipProvider>,
  );
}
// Las cifras que se mueven son dibujo (aria-hidden), y la copia invisible de lo que se escribe solo le da el alto al campo.
const clean = (markup: string) =>
  markup.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<span[^>]*data-digits[^>]*>(?:<span[^>]*><span[^>]*>.<\/span><\/span>)*<\/span>/g, "").replace(/<span[^>]*data-sizer[^>]*>[^<]*<\/span>/g, "");
const text = (markup: string) => clean(markup).replace(/<[^>]+>/g, "|").replace(/&nbsp;|\u00a0/g, " ").replace(/\|[|\s]*/g, "|");
const section = (markup: string, label: string) => new RegExp(`<section [^>]*aria-label="${label}"[\\s\\S]*?</section>`).exec(markup)?.[0] ?? "";
const labels = (markup: string) => [...markup.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]);
const field = (markup: string, label: string) => new RegExp(`<textarea[^>]*aria-label="${label}"[^>]*>([^<]*)</textarea>`).exec(markup)?.[1];

describe("TemplateEditor", () => {
  it("es el mismo menú que se lee: nombre, kcal, notas y todas las comidas juntas, y «Listo» vuelve a leerlo", () => {
    const markup = html(DAY, { notes: "Para arrancar" });
    expect(field(markup, "Nombre del menú")).toBe("Descenso gradual");
    expect(field(markup, "Notas")).toBe("Para arrancar");
    expect(text(markup)).toContain("|410|kcal por día, suma parcial|");
    expect(section(markup, "Desayuno")).not.toBe("");
    expect(section(markup, "Cena")).not.toBe("");
    expect(markup).toMatch(/<a [^>]*href="\/plantillas\?menu=t1"[^>]*>Listo<\/a>/);
    expect(markup).not.toMatch(/brand-surface|role="tab/);
  });

  it("dice «menú», y «plan» solo cuando es el del paciente", () => {
    const hints: TemplateImportHint[] = [{ id: "h1", kind: "UNPLACED", text: "1 copa de vino", page: 3 }];
    for (const markup of [html(DAY), html(WEEK, { day: "WED" }), html(WEEK, { day: "WEEK" }), html([]), html(DAY, { draft: true, hints, sections: [{ id: "s", title: "Agua", body: "Dos litros" }] })]) {
      expect(`${text(markup)} ${labels(markup).join(" ")}`).not.toMatch(/\bplantillas?\b|\bplan(es)?\b/i);
    }
  });

  it("cada alimento se lee igual que antes de editar: qué, su nota, la medida y los gramos", () => {
    const markup = html(DAY);
    expect(text(section(markup, "Desayuno"))).toContain("|Té|Sin azúcar|150 g|");
    expect(text(section(markup, "Desayuno"))).toContain("|Una fruta|");
    expect(text(section(markup, "Cena"))).toContain("|Pan|2 rebanadas|50 g|");
    expect(text(section(markup, "Cena"))).toContain("|Tarta|1 porción = 1 porción mediana|1½ porciones|");
  });

  it("tocar un renglón abre lo que se puede hacer; está cerrado y fuera del teclado hasta entonces", () => {
    const breakfast = section(html(DAY), "Desayuno");
    expect(breakfast.match(/<button[^>]*aria-expanded="false"[^>]*aria-controls=/g)).toHaveLength(2);
    expect(breakfast.match(/<div id="[^"]*"[^>]*inert=""/g)).toHaveLength(2);
    expect(breakfast).toContain('aria-label="Quitar Té de Desayuno"');
    expect(text(breakfast)).toContain("|10 kcal, 100 % de la comida|Proteínas 10,4 g|Carbohidratos 20 g|Grasas 3 g|Fibra 4 g|");
    expect(text(breakfast)).toContain("|Sin kcal: no suma al día.|");
  });

  it("las cantidades se cambian en el lugar: medida casera y porciones de receta", () => {
    const dinner = section(html(DAY), "Cena");
    expect(dinner).toMatch(/role="group" aria-label="[^"]*Pan[^"]*"/);
    expect(dinner).toContain('aria-label="Porciones de Tarta"');
    expect(text(dinner)).toContain("|100 kcal, 25 % de la comida|");
  });

  it("cada comida: cambiarle el nombre, sus acciones y agregarle algo; los macros van en el día y en cada alimento", () => {
    const markup = html(DAY);
    const dinner = section(markup, "Cena");
    expect(field(dinner, "Nombre de la comida")).toBe("Cena");
    expect(dinner).toContain('aria-label="Más acciones de Cena"');
    expect(dinner).toContain('aria-label="Agregar a Cena"');
    expect(text(dinner)).toContain("|400|kcal|");
    expect(text(dinner)).not.toContain("|Proteínas|");
    expect(text(markup)).toContain("|Agregar comida|");
    expect(markup).toContain('aria-label="Más opciones del menú"');
  });

  it("los macros del día están a la vista, con la fibra", () => {
    expect(text(html(DAY))).toContain("|Proteínas|31|g|Carbohidratos|60|g|Grasas|9|g|");
    expect(text(html(DAY))).toContain("|Fibra: 12 g por día · Editado el 25 dic|");
    // En una semana son los del día elegido.
    const wednesday = text(html(WEEK, { day: "WED" }));
    expect(wednesday).toContain("|Ver la semana|Proteínas|42|g|Carbohidratos|80|g|Grasas|12|g|");
    expect(wednesday).toContain("|Fibra: 16 g el miércoles · ");
  });

  it("para elegir una: el promedio que suma y de cuánto a cuánto van", () => {
    const markup = html([meal("m", "Merienda", [item("a", "Pan", 100), item("b", "Yogur", 200), free("c", "Fruta")], { isOptions: true })]);
    expect(text(markup)).toContain("|150|kcal en promedio|");
    expect(text(section(markup, "Merienda"))).toContain("|Elegí una, |150|kcal|en promedio|De 100 a 200 kcal|");
    // Entre opciones no hay una parte de la comida.
    expect(text(markup)).not.toContain("% de la comida");
  });

  it("una semana: el día elegido, sus comidas, copiarlo y ver la semana", () => {
    const markup = html(WEEK, { day: "WED" });
    expect(markup).toMatch(/aria-checked="true"[^>]*aria-label="Miércoles"/);
    expect(markup).toContain('aria-label="Martes, sin cargar"');
    expect(text(markup)).toContain("|Miércoles, |810|kcal,|suma parcial|");
    expect(text(section(markup, "Almuerzo del miércoles"))).toContain("|Pollo|150 g|");
    expect(text(markup)).not.toContain("|Sopa|");
    expect(text(section(markup, "Desayuno"))).toContain("|Igual todos los días|");
    expect(text(markup)).toContain("|Copiar este día a…|");
    expect(text(markup)).toContain("|Ver la semana|");
    expect(markup).toContain('href="/plantillas?menu=t1&amp;dia=mie"');
  });

  it("sin día en la dirección abre en el primero cargado; en una semana nueva, el lunes", () => {
    expect(html([meal("a", "Almuerzo", [item("y", "Pollo", 400, "WED")], { mode: "PER_DAY" })])).toMatch(/aria-checked="true"[^>]*aria-label="Miércoles"/);
    expect(html([meal("a", "Almuerzo", [], { mode: "PER_DAY" })])).toMatch(/aria-checked="true"[^>]*aria-label="Lunes/);
  });

  it("un día sin cargar lo dice, ofrece copiar otro y deja agregar en sus comidas", () => {
    const markup = html(WEEK, { day: "TUE" });
    expect(text(markup)).toContain("|Martes, sin cargar|");
    expect(text(markup)).toContain("|Copiar otro día acá|");
    expect(text(markup)).not.toContain("|Copiar este día a…|");
    expect(markup).toContain('aria-label="Agregar a Almuerzo del martes"');
  });

  it("la semana entera también deja agregar una comida", () => {
    expect(text(html(WEEK, { day: "WEEK" }))).toContain("|Agregar comida|");
  });

  it("la semana entera: lo de todos los días una vez y cada día con lo suyo, sin ninguno elegido", () => {
    const markup = html(WEEK, { day: "WEEK" });
    const t = text(markup);
    expect(markup).not.toMatch(/aria-checked="true"/);
    expect(t).toMatch(/\|Todos los días\|Desayuno\|Té, Una fruta\|Cena\|Pan, Tarta\|/);
    expect(t).toContain("|Lunes|710 kcal|Almuerzo|Sopa|");
    expect(t).toContain("|Martes|Sin cargar|");
    expect(t).toContain("|Miércoles|810 kcal|Almuerzo|Pollo|");
    expect(t).not.toContain("|Copiar este día a…|");
    expect(markup).toMatch(/<a [^>]*href="\/plantillas\?menu=t1"[^>]*>Listo<\/a>/);
  });

  it("sin comidas invita a la primera, con las de siempre a un toque", () => {
    const markup = html([]);
    expect(text(markup)).toContain("|Sin comidas|");
    expect(text(markup)).toContain("|¿Con qué comida empieza el día?|");
    for (const name of ["Desayuno", "Almuerzo", "Merienda", "Cena"]) expect(markup).toMatch(new RegExp(`<button[^>]*>(?:<svg[\\s\\S]*?</svg>)?${name}</button>`));
    expect(field(markup, "Nombre del menú")).toBe("Descenso gradual");
  });

  it("con las comidas de siempre todavía vacías dice por dónde empezar, y las muestra todas", () => {
    const markup = html([meal("d", "Desayuno", [], { mode: "PER_DAY" }), meal("c", "Cena", [], { mode: "PER_DAY" }), meal("o", "Colaciones", [], { isOptions: true })]);
    expect(text(markup)).toContain("|Sin alimentos|");
    expect(text(markup)).toContain("|Agregar al desayuno del lunes|");
    for (const label of ["Agregar a Desayuno del lunes", "Agregar a Cena del lunes", "Agregar a Colaciones"]) expect(labels(markup)).toContain(label);
    expect(labels(markup)).toContain("Jueves, sin cargar");
  });

  it("la energía del alcohol se nombra aparte de los tres macros", () => {
    const beer = { id: "b", name: "Cerveza", kcalPer100: 43.7, proteinPer100: 0.5, carbsPer100: 3.6, fatPer100: 0, fiberPer100: 0, alcoholPer100: 3.9 };
    const meals = templateMeals([{ id: "c", name: "Cena", items: [{ id: "i", foodId: "b", food: beer, customLabel: null, quantityGrams: 330, notes: null }] }]);
    const { protein, carbs, fat } = templateShape("PUBLISHED", meals).days[0]!.meals[0]!.shares!;
    expect(protein + carbs + fat).toBeCloseTo(16.4 / 43.7, 1);
    expect(text(html(meals))).toMatch(/\|Alcohol\|13\|g\|/);
    expect(html(DAY)).not.toMatch(/alcohol/i);
  });

  it("sin cantidades no muestra ceros en ningún lado", () => {
    const empty = item("r", null, null, "MON", { foodName: null, quantityGrams: null, recipe: { ...recipe, macrosIncomplete: true } });
    for (const day of ["MON", "WEEK"] as const) {
      const t = text(html([meal("c", "Cena", [empty, free("l", "Ensalada", "MON")], { mode: "PER_DAY" })], { day }));
      expect(t).toContain("|Menú sin cantidades: los macros aparecen cuando agregás alimentos o recetas.|");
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
    expect(text(section(html([meal!]), "Cena"))).toMatch(/\|Tarta\|[^|]*\|1 porción\|[\s\S]*\|Receta, macros incompletos\|Sin kcal: no suma al día\.\|/);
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
  });

  it("borrador: dice qué falta, y publicar espera a que no queden líneas sin ubicar", () => {
    const hints: TemplateImportHint[] = [
      { id: "h1", kind: "UNPLACED", text: "1 copa de vino", page: 3 },
      { id: "h2", kind: "COVER_LINES_DROPPED", count: 2 },
    ];
    const markup = html([meal("c", "Cena", [free("l", "Ensalada")])], { draft: true, hints });
    expect(text(markup)).toContain("|Importado de PDF · sin revisar · Editado el 25 dic|");
    expect(text(markup)).toContain("|Borrador. |Falta ubicar una línea|El PDF la trae, pero no dice en qué comida va.|Publicar|1 copa de vino|pág. 3|Ubicar|Descartar|1 aviso del importador|");
    expect(markup).toMatch(/<button[^>]*disabled=""[^>]*aria-describedby="[^"]+"[^>]*>Publicar</);
    // Los avisos arrancan cerrados, con la cuenta a la vista; abiertos si alguno pide vincular una receta.
    expect(markup).toMatch(/<details(?![^>]*open)/);
    const suggestion: TemplateImportHint = { id: "h3", kind: "RECIPE_SUGGESTION", itemId: "l", label: "Tarta", recipeId: "r", recipeName: "Tarta" } as TemplateImportHint;
    expect(html(DAY, { draft: true, hints: [...hints, suggestion] })).toMatch(/<details[^>]*open=""/);
    const ready = html(DAY, { draft: true, hints: hints.slice(1) });
    expect(text(ready)).toContain("|Listo para publicar|");
    expect(ready).toMatch(/<button(?![^>]*disabled="")[^>]*>Publicar</);
    expect(html(DAY)).not.toContain(">Publicar<");
  });

  it("los textos, enteros como se leen, y cómo agregar otro", () => {
    expect(text(html(DAY))).toContain("|Agregar texto|");
    const body = `Dos litros\npor día${"\nuna línea más".repeat(8)}`;
    const markup = html(DAY, { sections: [{ id: "s", title: "Agua", body }] });
    expect(text(markup)).toContain(`|Agua|${body}|`);
    expect(markup).not.toContain("Ver completo");
    expect(markup).toContain('aria-label="Más opciones de «Agua»"');
  });
});

describe("titleError", () => {
  it("un nombre muy corto no se guarda y dice por qué", () => {
    expect(titleError(" a ")).toBe("El nombre necesita al menos dos letras.");
    expect(titleError("")).toBe("El nombre necesita al menos dos letras.");
    expect(titleError(" Té ")).toBeNull();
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

describe("gramsError", () => {
  it.each([["0", null], ["80", null], ["", null], ["99999999", null]])("«%s» se manda, como en el formulario anterior", (value, expected) => {
    expect(gramsError(value, false)).toBe(expected);
  });
  it("lo que el campo no dejaba mandar, dice por qué", () => {
    expect(gramsError("-50", false)).toBe("La cantidad no puede ser negativa.");
    expect(gramsError("1.5", false)).toBe("Poné gramos enteros, sin decimales.");
    // «e» en un campo de número: el navegador da "" y avisa que no lo entiende.
    expect(gramsError("", true)).toBe("Escribí la cantidad con números.");
    expect(gramsError("1e999", false)).toBe("Escribí la cantidad con números.");
  });
});

describe("addMealNamed", () => {
  it("sin nombre (o solo espacios) no agrega nada y dice qué falta", async () => {
    const add = vi.fn(async () => {});
    expect(await addMealNamed("t1", "   ", add)).toEqual({ ok: false, error: "Poné un nombre." });
    expect(add).not.toHaveBeenCalled();
  });
  it("con nombre la agrega a este menú", async () => {
    const add = vi.fn<(data: FormData) => Promise<void>>(async () => {});
    expect(await addMealNamed("t1", " Colación ", add)).toEqual({ ok: true });
    expect(Object.fromEntries(add.mock.calls[0]![0])).toEqual({ templateId: "t1", name: "Colación" });
  });
});
