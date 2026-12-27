import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PLAN_IMPORT_TEXT, planSearchText, planShape, type PlanShapeMeal } from "@nutri-bot/core";

vi.mock("./actions", () => ({ createTemplateAction: vi.fn() }));

import { TemplateShelves, TemplatesView, type TemplateView } from "./templates-view";

const macros = (kcal: number) => ({ kcal, protein: 0, carbs: 0, fat: 0, fiber: 0 });
const meal = (name: string, kcals: (number | null)[], extra: Partial<PlanShapeMeal> = {}): PlanShapeMeal => ({
  id: name, name, mode: "EVERY_DAY", isOptions: false,
  items: kcals.map((kcal, i) => ({ id: `${name}${i}`, weekday: null, macros: kcal === null ? null : macros(kcal) })),
  ...extra,
});
const template = (
  id: string, title: string, meals: PlanShapeMeal[],
  { draft = false, imported = null as string | null, foods = [] as string[] } = {},
): TemplateView => ({
  id, title, draft, imported,
  searchText: planSearchText({ title, notes: null, meals: meals.map((m) => m.name), foods }),
  shape: planShape({ status: draft ? "DRAFT" : "PUBLISHED", meals }),
});

const LIBRARY = [
  template("dia", "Descenso gradual", [meal("Desayuno", [400]), meal("Cena", [1200.4])], { foods: ["Zapallo hervido"] }),
  template("semana", "Vegetariana", [
    meal("Almuerzo", [], { mode: "PER_DAY", items: [{ id: "x", weekday: "MON", macros: macros(700) }] }),
  ], { imported: PLAN_IMPORT_TEXT.importedPublished }),
  template("elegir", "Meriendas", [meal("Merienda", [100, 200], { isOptions: true })]),
  template("borrador", "Plan viejo", [meal("Cena", [null])], { draft: true, imported: PLAN_IMPORT_TEXT.importedUnreviewed }),
  template("nueva", "Plan nuevo", []),
];
const view = (templates = LIBRARY) => renderToStaticMarkup(<TemplatesView templates={templates} />);
const shelves = (query: string) => renderToStaticMarkup(<TemplateShelves templates={LIBRARY} query={query} onClear={() => {}} />);
const tile = (html: string, id: string) => new RegExp(`<a [^>]*href="/plantillas/${id}"[\\s\\S]*?</a>`).exec(html)?.[0] ?? "";
const headings = (html: string) => [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]);

describe("TemplatesView", () => {
  it("la franja lleva el título y todas las plantillas van en estantes, sin ninguna destacada", () => {
    const html = view();
    expect(html).toMatch(/<h1[^>]*>Plantillas<\/h1>/);
    expect(html.match(/href="\/plantillas\/dia"/g)).toHaveLength(1);
    expect(html).not.toContain("Ver plantilla");
  });

  it("dice cuántas hay y lleva al borrador", () => {
    const html = view();
    expect(html).toContain("5 plantillas");
    expect(html).toMatch(/<a [^>]*href="\/plantillas\/borrador"[^>]*>1 borrador para revisar<\/a>/);
    expect(view([LIBRARY[0]!])).toContain("1 plantilla<");
    expect(view([LIBRARY[0]!])).not.toContain("para revisar");
  });

  it("las pestañas siguen ahí, con Planes elegida", () => {
    expect(view()).toMatch(/aria-current="page"[^>]*href="\/plantillas"|href="\/plantillas"[^>]*aria-current="page"/);
    expect(view()).toContain('href="/plantillas/disenos"');
  });

  it("sin plantillas: explica para qué sirven y ofrece crear una, sin buscador", () => {
    const html = view([]);
    expect(html).toContain("Todavía no creaste ninguna plantilla");
    expect(html).toContain("Nueva plantilla");
    expect(html).not.toContain('type="search"');
  });
});

describe("TemplateShelves", () => {
  it("un estante por tipo y cada plantilla es un link con el dibujo dicho en palabras", () => {
    const html = shelves("");
    expect(headings(html)).toEqual(["Un día", "Semana completa", "Para elegir", "Para terminar"]);
    expect(html.match(/<a /g)).toHaveLength(LIBRARY.length);
    expect(tile(html, "dia")).toContain('aria-label="Descenso gradual. 1.600 kcal por día. Desayuno 400, Cena 1.200"');
    expect(tile(html, "semana")).toContain("Almuerzo. Lunes 700, martes sin cargar");
  });

  it("sin kcal dice por qué, y no muestra un cero", () => {
    const draft = tile(shelves(""), "borrador");
    expect(draft).toContain('aria-label="Plan viejo, borrador. Importada de PDF · sin revisar. Sin cantidades. Cena sin kcal"');
    expect(draft).toContain(">Borrador, sin cantidades<");
    expect(draft).toContain(`>${PLAN_IMPORT_TEXT.importedUnreviewed}<`);
    expect(draft).not.toMatch(/>0</);
    expect(tile(shelves(""), "nueva")).toContain(">Sin comidas<");
    expect(tile(shelves(""), "semana")).toContain(`>${PLAN_IMPORT_TEXT.importedPublished}<`);
  });

  it("una columna por comida y siete por semana, con lo que da la energía en tres verdes", () => {
    const macro = { kcal: 100, protein: 10, carbs: 10, fat: 0, fiber: 0 };
    const html = renderToStaticMarkup(
      <TemplateShelves
        templates={[template("p", "Pollo", [meal("Cena", [], { items: [{ id: "x", weekday: null, macros: macro }] })])]} query="" onClear={() => {}}
      />,
    );
    // La más alta llena el riel; carbohidratos y proteínas van adelante, a la mitad.
    expect(html.match(/height:[^;"]*/g)).toEqual(["height:max(100.00%, 0.375rem)", "height:100.00%", "height:50.00%"]);
    const rails = (id: string) => tile(shelves(""), id).match(/overflow-hidden rounded-\[var\(--r\)\]/g)!.length;
    expect([rails("dia"), rails("semana"), rails("elegir"), rails("nueva")]).toEqual([2, 7, 1, 1]);
  });

  it("avisa cuando la suma no cuenta todo", () => {
    const html = renderToStaticMarkup(
      <TemplateShelves templates={[template("p", "Parcial", [meal("Cena", [300, null])])]} query="" onClear={() => {}} />,
    );
    expect(tile(html, "p")).toContain(">Suma parcial<");
    expect(tile(html, "p")).toContain("300 kcal por día, suma parcial");
  });

  it("busca por alimento sin tildes y deja solo los estantes con resultados", () => {
    const html = shelves("ZAPALLO");
    expect(headings(html)).toEqual(["Un día"]);
    expect(html.match(/<a /g)).toHaveLength(1);
  });

  it("busca por el nombre de una comida", () => {
    expect(shelves("cena").match(/<a /g)).toHaveLength(2);
  });

  it("la escala es la de toda la biblioteca: buscar no cambia el alto de las pilas", () => {
    const heights = (html: string) => tile(html, "elegir").match(/height:[^"]*/g);
    expect(heights(shelves("meriendas"))).toEqual(heights(shelves("")));
  });

  it("sin resultados repite lo buscado y ofrece borrarlo", () => {
    const html = shelves(" sushi ");
    expect(html).toContain("No hay plantillas con “sushi”.");
    expect(html).toContain("Borrar la búsqueda</button>");
    expect(html).not.toContain("<a ");
  });
});
