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
  { draft = false, imported = null as string | null, day = 1, foods = [] as string[] } = {},
): TemplateView => ({
  id, title, draft, imported,
  updatedAt: new Date(Date.UTC(2026, 0, day)),
  edited: `Editada el ${day} ene`,
  searchText: planSearchText({ title, notes: null, meals: meals.map((m) => m.name), foods }),
  shape: planShape({ status: draft ? "DRAFT" : "PUBLISHED", meals }),
});

const LIBRARY = [
  template("dia", "Descenso gradual", [meal("Desayuno", [400]), meal("Cena", [1200.4])], { day: 5, foods: ["Zapallo hervido"] }),
  template("semana", "Vegetariana", [
    meal("Almuerzo", [], { mode: "PER_DAY", items: [{ id: "x", weekday: "MON", macros: macros(700) }] }),
  ], { day: 3, imported: PLAN_IMPORT_TEXT.importedPublished }),
  template("elegir", "Meriendas", [meal("Merienda", [100, 200], { isOptions: true })]),
  template("borrador", "Plan viejo", [meal("Cena", [null])], { draft: true, imported: PLAN_IMPORT_TEXT.importedUnreviewed, day: 9 }),
  template("nueva", "Plan nuevo", []),
];
const view = (templates = LIBRARY) => renderToStaticMarkup(<TemplatesView templates={templates} />);
const shelves = (query: string) => renderToStaticMarkup(<TemplateShelves templates={LIBRARY} currentId="dia" query={query} onClear={() => {}} />);
const surface = (html: string) => /<section aria-label="Descenso gradual"[\s\S]*?Ver plantilla<\/a>/.exec(html)?.[0] ?? "";
const tile = (html: string, id: string) => new RegExp(`<a [^>]*href="/plantillas/${id}"[\\s\\S]*?</a>`).exec(html)?.[0] ?? "";
const headings = (html: string) => [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => m[1]);

describe("TemplatesView", () => {
  it("la superficie muestra la última editada que está terminada, con sus comidas, sus kcal y el link", () => {
    const html = surface(view());
    // La fecha de la que se ve: hay un borrador editado después, y pudo editarla otra persona del equipo.
    expect(html).toContain(">Editada el 5 ene<");
    expect(view()).not.toContain("La última que editaste");
    expect(html).toMatch(/<h2[^>]*>Descenso gradual<\/h2>/);
    expect(html).toMatch(/Desayuno[\s\S]*400[\s\S]*Cena[\s\S]*1\.200/);
    expect(html).toContain("1.600");
    expect(html).toContain("kcal por día");
    expect(html).toContain('href="/plantillas/dia"');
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

  it("sin plantillas: explica para qué sirven y ofrece crear una, sin buscador ni superficie", () => {
    const html = view([]);
    expect(html).toContain("Todavía no creaste ninguna plantilla");
    expect(html).toContain("Nueva plantilla");
    expect(html).not.toContain('type="search"');
    expect(html).not.toContain("Editada el");
  });
});

describe("TemplateShelves", () => {
  it("un estante por tipo y cada plantilla es un link con el dibujo dicho en palabras", () => {
    const html = shelves("");
    expect(headings(html)).toEqual(["Un día", "Semana completa", "Para elegir", "Para terminar"]);
    expect(html.match(/<a /g)).toHaveLength(LIBRARY.length);
    expect(tile(html, "dia")).toContain('aria-label="Descenso gradual. 1.600 kcal por día. Desayuno 400, Cena 1.200"');
    expect(tile(html, "dia")).toContain('aria-current="true"');
    expect(tile(html, "semana")).not.toContain("aria-current");
    expect(tile(html, "semana")).toContain("Almuerzo. Lunes 700, martes sin cargar");
  });

  it("sin kcal dice por qué, y no muestra un cero", () => {
    const draft = tile(shelves(""), "borrador");
    expect(draft).toContain('aria-label="Plan viejo, borrador. Importada de PDF · sin revisar. Sin cantidades. Cena sin kcal"');
    expect(draft).toContain(`>${PLAN_IMPORT_TEXT.draftChip}<`);
    expect(draft).toContain(`>${PLAN_IMPORT_TEXT.importedUnreviewed}<`);
    expect(draft).toContain(">Sin cantidades<");
    expect(draft).not.toMatch(/>0</);
    expect(tile(shelves(""), "nueva")).toContain(">Sin comidas<");
    expect(tile(shelves(""), "semana")).toContain(`>${PLAN_IMPORT_TEXT.importedPublished}<`);
  });

  it("avisa cuando la suma no cuenta todo", () => {
    const html = renderToStaticMarkup(
      <TemplateShelves templates={[template("p", "Parcial", [meal("Cena", [300, null])])]} currentId="" query="" onClear={() => {}} />,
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
