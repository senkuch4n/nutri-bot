import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params.current, useRouter: () => ({ push: vi.fn() }) }));

import type { RecipeReadingView } from "./recipe-reader";
import { recipesHref, recipesHrefFor } from "./recipes-href";
import { RecipesView } from "./recipes-view";

const recipe = (id: string, name: string, extra: Partial<RecipeReadingView> = {}): RecipeReadingView => ({
  id,
  name,
  status: "PUBLISHED",
  origin: "MANUAL",
  type: "MAIN_DISH",
  moments: ["LUNCH"],
  tags: [],
  portionHousehold: "1 plato",
  perPortion: { kcal: 375, protein: 35.9, carbs: 31.6, fat: 11.7, fiber: 4 },
  macrosIncomplete: false,
  photoId: null,
  draftThumbId: null,
  photoCredit: null,
  photoUrl: null,
  sourceName: null,
  importFile: null,
  importPage: null,
  searchText: name.toLowerCase(),
  updatedAt: "2026-12-26T00:00:00.000Z",
  yieldPortions: 4,
  preparation: "Cortar.\nHornear.",
  tips: null,
  ingredients: [{ name: "Batatas", household: "3 unidades", grams: 700, noQuantity: false }],
  uncounted: [],
  ...extra,
});
const render = (recipes: RecipeReadingView[], tab: "publicadas" | "revisar" | "archivadas" = "publicadas", revisar = 0) =>
  renderToStaticMarkup(<RecipesView tab={tab} counts={{ publicadas: recipes.length, revisar, archivadas: 0 }} recipes={recipes} />);
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const reading = (html: string) => /<article[\s\S]*<\/article>/.exec(html)?.[0] ?? "";
const library = (html: string) => html.replace(/<article[\s\S]*<\/article>/, "");
const rows = (html: string) => [...html.matchAll(/<div[^>]*role="option"[\s\S]*?<\/div>/g)].map((m) => text(m[0]));
const open = (id: string) => (params.current = new URLSearchParams({ receta: id }));

beforeEach(() => void (params.current = new URLSearchParams()));

describe("La lista", () => {
  it("agrupa por momento del día, con las kcal de una porción", () => {
    const html = render([recipe("a", "Tarta"), recipe("b", "Avena", { moments: ["BREAKFAST"], perPortion: { kcal: 1249.6, protein: 1, carbs: 1, fat: 1, fiber: 0 } })]);
    expect(rows(html)).toEqual(["Avena 1.250", "Tarta 375"]);
    expect(text(library(html))).toContain("Desayuno 1 Avena 1.250 Almuerzo y cena 1 Tarta 375");
    expect(html).toMatch(/role="listbox"[^>]*tabindex="0"/i);
  });

  it("ofrece los momentos, con Todas elegida", () => {
    const html = render([recipe("a", "A")]);
    const group = /aria-label="Momento del día"[\s\S]*?<\/div>/.exec(html)![0];
    expect(group.match(/aria-pressed/g)).toHaveLength(6);
    expect(text(/<button[^>]*aria-pressed="true"[\s\S]*?<\/button>/.exec(group)![0])).toBe("Todas");
  });

  it("«Nueva receta» es un botón con nombre, del que nace el modal", () => {
    expect(render([recipe("a", "A")])).toMatch(/<a(?=[^>]*data-new-recipe)(?=[^>]*aria-label="Nueva receta")(?=[^>]*href="\/recetas\/nueva")/);
  });

  it("desde las publicadas se llega a los borradores solo si hay, y de ahí se vuelve", () => {
    const html = render([recipe("a", "A")], "publicadas", 2);
    expect(html).toContain('href="/recetas?estado=revisar"');
    expect(text(html)).toContain("2 borradores");
    expect(text(render([recipe("a", "A")], "publicadas", 1))).toContain("1 borrador ");
    expect(render([recipe("a", "A")])).not.toContain("estado=revisar");
    const missing = { status: "DRAFT" as const, perPortion: null, yieldPortions: null };
    const drafts = render([recipe("a", "A", missing)], "revisar", 1);
    expect(rows(drafts)).toEqual(["A Falta cuánto rinde"]);
    expect(drafts).toContain('href="/recetas"');
  });

  it("sin recetas lo dice, sin buscador ni ficha, y deja cargar la primera", () => {
    const html = render([]);
    expect(text(html)).toContain("Todavía no hay recetas");
    expect(html).not.toContain('role="search"');
    expect(html).toContain('href="/recetas/nueva"');
    expect(text(render([], "archivadas", 1))).toContain("No hay recetas archivadas.");
  });
});

describe("La receta", () => {
  it("sin una en la dirección se lee la primera de la lista", () => {
    const html = render([recipe("a", "Tarta"), recipe("b", "Avena", { moments: ["BREAKFAST"] })]);
    expect(html).toContain('data-open="false"');
    expect(reading(html)).toContain('href="/recetas/b"');
    open("otra");
    expect(reading(render([recipe("a", "Tarta")]))).toContain('href="/recetas/a"');
  });

  it("?receta= la abre: qué aporta una porción y cómo se hace, con la cantidad en el paso", () => {
    open("b");
    const html = render([recipe("a", "Albóndigas"), recipe("b", "Budín", { preparation: "Cortar las batatas.\n2. Hornear.", tips: "Dura 3 días." })]);
    expect(html).toContain('data-open="true"');
    const page = text(reading(html));
    expect(page).toContain("Plato principal Budín 4 g de fibra por porción Porción: 1 plato 375 kcal por porción");
    expect(page).toMatch(/Proteínas \d+ % 35,9 g/);
    expect(page).toContain("4 porciones");
    expect(page).toContain("Batatas 3 unidades 700 g");
    expect(page).toContain("1 Cortar las batatas 700 g . 2 Hornear.");
    expect(page).toContain("Tips y conservación Dura 3 días.");
  });

  it("no ofrece agregar una foto; si tiene, la muestra y nombra el crédito", () => {
    expect(text(reading(render([recipe("a", "A")])))).not.toContain("foto");
    const page = reading(render([recipe("a", "A", { photoId: "p", photoUrl: "/api/recetas/fotos/p?size=thumb", photoCredit: "Ana", sourceName: "Recetario" })]));
    expect(page).toContain("/api/recetas/fotos/p?size=full");
    expect(text(page)).toMatch(/Recetario.*Ana/);
  });

  it("la foto va adentro de la tarjeta; la página de origen de un borrador no es una foto del plato", () => {
    const energy = (html: string) => /<section class="brand-surface[\s\S]*?<\/section>/.exec(reading(html))![0];
    expect(energy(render([recipe("a", "A", { photoId: "p" })]))).toContain("/api/recetas/fotos/p?size=full");
    expect(energy(render([recipe("a", "A", { photoId: "p", perPortion: null, yieldPortions: null })]))).toContain("/api/recetas/fotos/p?size=full");
    const draft = render([recipe("a", "A", { status: "DRAFT", photoUrl: "/api/recetas/importacion/x?size=thumb" })], "revisar", 1);
    expect(reading(draft)).not.toContain("<img");
  });

  it("lo que va a gusto cierra la lista en un renglón, y lo que no tiene cantidad lo dice", () => {
    const ing = (name: string, over = {}) => ({ name, household: null, grams: null, noQuantity: false, ...over });
    const page = text(reading(render([recipe("a", "A", { ingredients: [ing("Sal", { noQuantity: true }), ing("Harina", { grams: 200 }), ing("Laurel"), ing("Pimienta", { noQuantity: true })] })])));
    expect(page).toContain("Harina 200 g Laurel Sin cantidad A gusto: Sal · Pimienta");
  });

  it("avisa qué ingredientes no cuentan para los macros", () => {
    expect(text(render([recipe("a", "A", { uncounted: ["Suero"] })]))).toContain("Los macros no cuentan: Suero. Le falta el alimento o los gramos.");
    expect(text(render([recipe("a", "A", { uncounted: ["Avena", "Berro", "Coco"] })]))).toContain("Los macros no cuentan: Avena, Berro y Coco. Les falta el alimento o los gramos.");
  });

  it("un borrador sin rendimiento lo dice, muestra de dónde salió y lleva a terminarlo", () => {
    const page = reading(
      render([recipe("a", "A", { status: "DRAFT", perPortion: null, yieldPortions: null, portionHousehold: null, importLabel: "Cenas 2 · pág. 7" })], "revisar"),
    );
    expect(text(page)).toContain("Falta cuántas porciones rinde");
    expect(text(page)).toContain("Cenas 2 · pág. 7");
    expect(text(page)).toContain("Terminar");
    expect(page).toContain('href="/recetas/revisar/a"');
    expect(page).not.toContain("Una porción más");
  });
});

it("los enlaces conservan el estado y la receta", () => {
  expect(recipesHref("publicadas")).toBe("/recetas");
  expect(recipesHrefFor({ id: "x", status: "ARCHIVED" })).toBe("/recetas?estado=archivadas&receta=x");
  expect(recipesHrefFor(null)).toBe("/recetas");
});
