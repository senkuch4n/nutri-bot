import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params.current, useRouter: () => ({ push: vi.fn() }) }));

import type { RecipeReadingView } from "./recipe-reading";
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
const cut = (html: string, tag: string) => new RegExp(`<${tag}[\\s\\S]*</${tag}>`).exec(html)?.[0] ?? "";
const reading = (html: string) => cut(html, "article");
const library = (html: string) => html.replace(/<article[\s\S]*<\/article>/, "");
/** El panel verde de la biblioteca, que comparten la destacada y la receta abierta. */
const panel = (html: string) => /<div data-panel[\s\S]*?<\/section>/.exec(library(html))?.[0] ?? "";
const rows = (html: string) => [...library(html).matchAll(/<button[^>]*data-recipe="[\s\S]*?<\/button>/g)].map((m) => text(m[0]));
const headings = (html: string) => [...library(html).matchAll(/<h3[\s\S]*?<\/h3>/g)].map((m) => text(m[0]));
const open = (id: string) => {
  params.current = new URLSearchParams(`receta=${id}`);
};
const macros = (protein: number) => ({ kcal: 375, protein, carbs: 31.6, fat: 11.7, fiber: 4 });

beforeEach(() => {
  params.current = new URLSearchParams();
});

describe("Biblioteca", () => {
  it("el panel muestra la de más proteína y los estantes el resto, cada una una sola vez", () => {
    const html = render([
      recipe("a", "Albóndigas", { moments: ["LUNCH", "DINNER"] }),
      recipe("b", "Budín", { moments: ["BREAKFAST", "AFTERNOON_SNACK"] }),
      recipe("m", "Merluza", { perPortion: macros(41.2) }),
    ]);
    expect(html).not.toContain("<article");
    expect(text(panel(html))).toMatch(/^La de más proteína Merluza 375 kcal por porción Ver receta Proteínas 41,2 g/);
    expect(headings(html)).toEqual(["Desayuno", "Almuerzo y cena"]);
    expect(rows(html)).toEqual(["Budín 375 kcal", "Albóndigas 375 kcal"]);
    expect(text(html)).toContain("3 recetas");
    expect(html).toContain('href="/recetas/nueva"');
  });

  it("los macros se leen en gramos y con la parte de la energía, sin depender del dibujo", () => {
    const html = panel(render([recipe("a", "A")]));
    expect(text(html)).toMatch(/Proteínas 35,9 g ?, 38 % de la energía/);
    expect(html.match(/data-capsule="/g)).toHaveLength(3);
    expect(html).toMatch(/aria-hidden="true"[^>]*data-capsules|data-capsules[^>]*aria-hidden="true"/);
  });

  it("la misma receta se dibuja igual en el panel y en el estante, aunque haya otra muy cargada", () => {
    const heights = (extra: RecipeReadingView[]) => {
      const html = render([recipe("a", "A"), recipe("b", "B"), ...extra]);
      const mark = /<button[^>]*data-recipe="b"[\s\S]*?<\/button>/.exec(html)?.[0] ?? "";
      return {
        panel: [...panel(html).matchAll(/data-fill[^>]*translateY\(([\d.]+)%/g)].map((m) => Math.round(100 - Number(m[1]))),
        mark: [...mark.matchAll(/height:([\d.]+)%/g)].map((m) => Math.round(Number(m[1]))),
      };
    };
    const alone = heights([]);
    expect(alone.panel).toHaveLength(3);
    expect(alone.mark).toEqual(alone.panel);
    expect(heights([recipe("c", "Fruta", { perPortion: { kcal: 80, protein: 0, carbs: 20, fat: 0, fiber: 2 } })])).toEqual(alone);
  });

  it("las kcal llevan el punto de los miles en el panel y en los estantes", () => {
    const html = render([recipe("a", "A", { perPortion: { ...macros(50), kcal: 1249 } }), recipe("b", "B", { perPortion: { ...macros(20), kcal: 1445.6 } })]);
    expect(text(panel(html))).toContain("1.249 kcal");
    expect(rows(html)).toEqual([expect.stringContaining("1.446 kcal")]);
  });

  it("con una sola receta el lado derecho lo dice en lugar de quedar vacío", () => {
    const html = render([recipe("a", "A")]);
    expect(rows(html)).toEqual([]);
    expect(text(html)).toContain("Por ahora es la única.");
  });

  it("con foto, la foto ocupa el lugar de las cápsulas en el panel y en el estante; los gramos siguen", () => {
    const photo = { photoId: "p", photoUrl: "/api/recetas/fotos/p?size=thumb" };
    const html = render([recipe("a", "A", { ...photo, perPortion: macros(40) }), recipe("b", "B", photo)]);
    expect(panel(html)).toContain("/api/recetas/fotos/p?size=full");
    expect(text(panel(html))).toContain("40 g");
    expect(html.match(/<button[^>]*data-recipe="b"[\s\S]*?<\/button>/)?.[0]).toContain('src="/api/recetas/fotos/p?size=thumb"');
  });

  it("ofrece los momentos como opciones excluyentes, con Todas elegida", () => {
    const html = render([recipe("a", "A")]);
    expect(html).toMatch(/role="radiogroup" aria-label="Momento del día"|aria-label="Momento del día"[^>]*role="radiogroup"/);
    expect(html.match(/role="radio"/g)).toHaveLength(6);
    expect(text(/<button[^>]*aria-checked="true"[\s\S]*?<\/button>/.exec(html)?.[0] ?? "")).toContain("Todas");
  });

  it("los estantes son una sola parada del teclado", () => {
    const html = render([recipe("a", "A"), recipe("b", "B"), recipe("c", "C")]);
    expect(html.match(/<button[^>]*data-recipe[^>]*tabindex="0"/gi)).toHaveLength(1);
    expect(html.match(/<button[^>]*data-recipe[^>]*tabindex="-1"/gi)).toHaveLength(1);
  });

  it("desde las publicadas se llega a los borradores solo si hay, con un enlace a la vista", () => {
    const html = render([recipe("a", "A")], "publicadas", 2);
    expect(html).toContain('href="/recetas?estado=revisar"');
    expect(text(html)).toContain("2 borradores para terminar");
    expect(text(render([recipe("a", "A")], "publicadas", 1))).toContain("1 borrador para terminar");
    expect(render([recipe("a", "A")])).not.toContain("estado=revisar");
  });

  it("borradores: dicen qué falta, sin cápsulas vacías, y vuelven a las publicadas", () => {
    const missing = { status: "DRAFT" as const, perPortion: null, yieldPortions: null };
    const html = render([recipe("a", "A", missing), recipe("b", "B", missing)], "revisar", 2);
    expect(text(html)).toContain("2 borradores ");
    expect(text(panel(html))).toMatch(/^Para terminar A Falta cuántas porciones rinde/);
    expect(rows(html)).toEqual(["B Falta cuánto rinde"]);
    expect(html).not.toContain("data-capsule");
    expect(html).toContain('href="/recetas"');
  });

  it("sin archivadas lo dice", () => {
    expect(text(render([], "archivadas", 1))).toContain("No hay recetas archivadas.");
  });

  it("sin ninguna receta invita a cargar la primera, sin buscador ni filtros", () => {
    const html = render([]);
    expect(text(html)).toContain("Todavía no hay recetas");
    expect(html).not.toContain('role="search"');
    expect(html).toContain('href="/recetas/nueva"');
  });
});

describe("Receta abierta", () => {
  it("?receta= la abre: el mismo panel pasa a ser esa receta y al lado se lee cómo se hace", () => {
    open("b");
    const html = render([recipe("a", "Albóndigas"), recipe("b", "Budín")]);
    const page = reading(html);
    expect(page).toContain('aria-label="Budín"');
    expect(page).toContain('href="/recetas/b"');
    expect(text(panel(html))).toMatch(/^Plato principal Budín 375 kcal por porción/);
    expect(text(page)).toContain("1 plato por porción · 4 g de fibra");
    expect(text(page)).toContain("4 porciones");
    expect(text(page)).toMatch(/700 .*g 3 unidades Batatas/);
    expect(text(page)).toMatch(/1 Cortar\. 2 Hornear\./);
    // La biblioteca queda montada, con sus estantes, pero no se puede usar.
    expect(rows(html)).toEqual(["Budín 375 kcal"]);
    expect(library(html)).toMatch(/inert=""/);
  });

  it("si la receta de la dirección no está en la lista, queda la biblioteca", () => {
    open("otra");
    const html = render([recipe("a", "A")]);
    expect(html).not.toContain("<article");
    expect(html).not.toContain('inert=""');
  });

  it("sin foto ofrece agregarla en la edición; con foto nombra el crédito", () => {
    open("a");
    expect(text(reading(render([recipe("a", "A")])))).toContain("Agregar foto");
    const page = reading(render([recipe("a", "A", { photoId: "p", photoUrl: "/api/recetas/fotos/p?size=thumb", photoCredit: "Ana", sourceName: "Recetario" })]));
    expect(page).toContain("/api/recetas/fotos/p?size=full");
    expect(text(page)).not.toContain("Agregar foto");
    expect(text(page)).toMatch(/Recetario.*Ana/);
  });

  it("lo que va a gusto cierra la lista en un renglón, y lo que no tiene cantidad lo dice", () => {
    open("a");
    const ing = (name: string, over = {}) => ({ name, household: null, grams: null, noQuantity: false, ...over });
    const page = text(reading(render([recipe("a", "A", { ingredients: [ing("Sal", { noQuantity: true }), ing("Harina", { grams: 200 }), ing("Laurel"), ing("Pimienta", { noQuantity: true })] })])));
    expect(page).toMatch(/200 .*Harina Sin cantidad Laurel A gusto: Sal · Pimienta/);
  });

  it("avisa qué ingredientes no cuentan para los macros", () => {
    open("a");
    expect(text(render([recipe("a", "A", { uncounted: ["Suero"] })]))).toContain("Los macros no cuentan: Suero. Le falta el alimento o los gramos.");
    expect(text(render([recipe("a", "A", { uncounted: ["Avena", "Berro", "Coco"] })]))).toContain("Los macros no cuentan: Avena, Berro y Coco. Les falta el alimento o los gramos.");
  });

  it("un borrador sin rendimiento lo dice, muestra de dónde salió y lleva a terminarlo", () => {
    open("a");
    const page = reading(
      render([recipe("a", "A", { status: "DRAFT", perPortion: null, yieldPortions: null, portionHousehold: null, importLabel: "Cenas 2 · pág. 7" })], "revisar"),
    );
    expect(text(page)).toContain("Falta cuántas porciones rinde");
    expect(text(page)).toContain("Cenas 2 · pág. 7");
    expect(text(page)).toContain("Terminar");
    expect(page).toContain('href="/recetas/revisar/a"');
    expect(page).not.toContain("Una porción más");
    expect(page).not.toContain("data-capsule");
  });
});

it("los enlaces conservan el estado y la receta", () => {
  expect(recipesHref("publicadas")).toBe("/recetas");
  expect(recipesHrefFor({ id: "x", status: "ARCHIVED" })).toBe("/recetas?estado=archivadas&receta=x");
  expect(recipesHrefFor(null)).toBe("/recetas");
});
