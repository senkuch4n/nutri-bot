import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { filterPlans, groupPlans, planShape, planSearchText } from "@nutri-bot/core";

const address = vi.hoisted(() => ({ search: "", id: undefined as string | undefined }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address.search), useParams: () => (address.id ? { id: address.id } : {}), useRouter: () => ({}),
}));
vi.mock("./actions", () => ({ createTemplateAction: vi.fn() }));

import { MenuList } from "./menu-list";
import type { MenuMeal, MenuView } from "./menu-view";
import { NoMatches, TemplatesView } from "./templates-view";

type Food = MenuMeal["servings"][number]["foods"][number];
const food = (name: string, extra: Partial<Food> = {}): Food => ({ id: name, name, note: null, amount: null, grams: null, ...extra });
const serving = (foods: Food[], kcal: number | null, partial = false) => ({ kcal, partial, foods });
const meal = (name: string, servings: MenuMeal["servings"], extra: Partial<MenuMeal> = {}): MenuMeal => ({ id: name, name, perDay: servings.length > 1, options: false, servings, ...extra });
const menu = (id: string, title: string, meals: MenuMeal[], shape: Partial<MenuView["shape"]>, extra: Partial<MenuView> = {}): MenuView => ({
  id, title, notes: null, draft: false, imported: false, notices: 0, texts: [], firstDay: "MON", days: null, meals,
  searchText: planSearchText({ title, notes: null, meals: meals.map((m) => m.name), foods: meals.flatMap((m) => m.servings.flatMap((s) => s.foods.map((f) => f.name))) }),
  shape: { ...planShape({ status: "PUBLISHED", meals: [] }), kind: "DAY", missing: null, ...shape },
  ...extra,
});
const none = serving([], null);
const MENUS = [
  menu("semana", "Vegetariana", [
    meal("Desayuno", [serving([food("Avena")], 300)]),
    meal("Almuerzo", [none, serving([food("Lentejas")], 612), serving([food("Garbanzos")], 580), none, none, none, none]),
  ], { kind: "WEEK", weekly: true, kcal: 896 }, {
    firstDay: "TUE", days: [null, 912, 880, null, null, null, null].map((kcal) => ({ kcal, partial: false })),
  }),
  menu("dia", "Descenso gradual", [
    meal("Desayuno", [serving([food("Leche", { amount: "1 taza", grams: "200 g" }), food("Pan", { grams: "50 g", note: "Tostado" })], 412.4)]),
    meal("Cena", [serving([food("Sopa a gusto")], null)]),
    meal("Colación", [serving([food("Fruta"), food("Yogur")], 120)], { options: true }),
  ], { kcal: 1820, partial: true }, { notes: "Con horarios ordenados.", texts: [{ id: "s", title: "Recomendaciones", body: "Agua.\nCaminar." }] }),
  menu("texto", "Sin cuentas", [meal("Cena", [serving([food("Lo de siempre")], null)])], { kcal: null, missing: "QUANTITIES" }),
  menu("borrador", "Descenso anterior", [meal("Cena", [serving([food("Zapallo")], 200)])], { kind: "UNFINISHED", kcal: 1300 }, { draft: true, imported: true, notices: 7 }),
  menu("nuevo", "Menú nuevo", [], { kind: "UNFINISHED", kcal: null, missing: "MEALS" }),
];
const view = ({ initialMenu, day, ...props }: Partial<Parameters<typeof TemplatesView>[0]> & { initialMenu?: string; day?: string } = {}) => {
  address.search = new URLSearchParams({ ...(initialMenu && { menu: initialMenu }), ...(day && { dia: day }) }).toString();
  return renderToStaticMarkup(<TemplatesView menus={MENUS} {...props} />);
};
// Las cifras que se mueven son dibujo (aria-hidden): el número entero va aparte, para leerse.
const words = (html: string) => html.replace(/<span[^>]*data-digits[^>]*>(?:<span[^>]*><span[^>]*>.<\/span><\/span>)*<\/span>/g, "").replace(/<[^>]+>/g, " ").replace(/ /g, " ").replace(/\s+/g, " ").trim();
const rows = (html: string) => [...html.matchAll(/<div[^>]*role="option"[\s\S]*?<\/div>/g)].map((m) => m[0]);
const reader = (html: string) => /<article[\s\S]*<\/article>/.exec(html)![0];

describe("la lista", () => {
  it("dice qué es, con dos secciones: Menús y Diseños de PDF", () => {
    const html = view();
    expect(html).toMatch(/<h1[^>]*>Plantillas<\/h1>/);
    expect(html).toMatch(/<a [^>]*(aria-current="page"[^>]*href="\/plantillas"|href="\/plantillas"[^>]*aria-current="page")[^>]*>Menús<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/plantillas\/disenos"[^>]*>Diseños de PDF<\/a>/);
    expect(html).toMatch(/<button[^>]*aria-label="Nuevo menú"/);
    expect(words(html)).not.toMatch(/\bplan(es)?\b/i);
  });

  it("agrupa los menús, de menos a más kcal: el nombre, su total y solo lo que hay que saber antes de abrirlo", () => {
    const html = view();
    expect([...html.matchAll(/role="group" aria-labelledby="([^"]+)"/g)]).toHaveLength(3);
    expect(rows(html).map(words)).toEqual([
      "Descenso gradual Suma parcial 1.820 kcal por día",
      "Sin cuentas Sin cantidades",
      "Vegetariana 896 kcal por día en promedio",
      "Descenso anterior Borrador 1.300 kcal por día",
      "Menú nuevo Sin comidas",
    ]);
    for (const title of ["Un día", "Semana completa", "Para terminar"]) expect(html).toContain(`>${title}<`);
  });

  it("en el grupo de semanas el nombre no repite que es una semana; el menú abierto sí lo dice entero", () => {
    const html = view({ menus: [{ ...MENUS[0]!, title: "Sin TACC, semana completa" }], initialMenu: "semana" });
    expect(words(rows(html)[0]!)).toBe("Sin TACC 896 kcal por día en promedio");
    expect(reader(html)).toMatch(/<h2[^>]*>Sin TACC, semana completa<\/h2>/);
  });

  it("sin menús explica para qué sirven y ofrece crear uno, sin buscador ni lista", () => {
    const html = view({ menus: [] });
    expect(html).toContain("Todavía no hay menús.");
    expect(html).toContain("Armá un menú una vez y usalo con cada paciente que lo necesite");
    expect(html).toContain("Crear mi primer menú");
    expect(html).not.toContain('type="search"');
    expect(html).not.toContain('role="listbox"');
  });

  it("busca por alimento, deja los grupos con resultados y dice dónde está", () => {
    const groups = groupPlans(filterPlans(MENUS, "LENTEJÁS"));
    const html = renderToStaticMarkup(<MenuList groups={groups} query="LENTEJÁS" current="dia" onPick={vi.fn()} onKeyDown={vi.fn()} listRef={createRef()} />);
    expect(rows(html).map(words)).toEqual(["Vegetariana Almuerzo del martes: lentejas 896 kcal por día en promedio"]);
    expect(html).not.toContain(">Un día<");
    // El elegido no está entre los resultados: la lista no dice que lo esté.
    expect(html).not.toContain("aria-activedescendant");
  });

  it("sin resultados repite lo buscado y ofrece borrarlo", () => {
    const html = renderToStaticMarkup(<NoMatches query=" sushi " onClear={vi.fn()} />);
    expect(html).toContain("No hay menús con “sushi”");
    expect(html).toContain("Borrar la búsqueda</button>");
  });
});

describe("la elección", () => {
  const selected = (html: string) => rows(html).filter((r) => r.includes('aria-selected="true"')).map((r) => /id="menu-([^"]+)"/.exec(r)![1]);
  it("sin nada en la dirección muestra el primero de la lista, sin abrirlo en el teléfono", () => {
    const html = view();
    expect(selected(html)).toEqual(["dia"]);
    expect(html).toContain('data-open="false"');
    expect(html).toMatch(/role="listbox"[^>]*aria-activedescendant="menu-dia"/);
  });
  it("con un menú en la dirección abre ese", () => {
    const html = view({ initialMenu: "semana" });
    expect(selected(html)).toEqual(["semana"]);
    expect(html).toContain('data-open="true"');
    expect(reader(html)).toMatch(/<h2[^>]*>Vegetariana<\/h2>/);
  });
  it("uno que ya no existe no rompe: vuelve al primero", () => {
    const html = view({ initialMenu: "borrado" });
    expect(selected(html)).toEqual(["dia"]);
    expect(html).toContain('data-open="false"');
  });
});

describe("editando", () => {
  const editing = (id: string, props = {}) => {
    address.id = id;
    try {
      return view({ children: <p>El editor</p>, ...props });
    } finally {
      address.id = undefined;
    }
  };
  it("la lista sigue ahí con el mismo menú elegido, y el editor ocupa el lugar del que se lee", () => {
    const html = editing("semana");
    expect(rows(html)).toHaveLength(MENUS.length);
    expect(html).toMatch(/id="menu-semana"[^>]*aria-selected="true"/);
    expect(html).toContain('data-open="true"');
    expect(words(reader(html))).toBe("El editor");
  });
  it("uno recién creado se edita aunque todavía no esté en la lista", () => {
    expect(words(reader(editing("nuevo-1")))).toBe("El editor");
    expect(words(reader(editing("nuevo-1", { menus: [] })))).toBe("El editor");
  });
  it("sin editar, lo que venga de la página no se muestra", () => {
    expect(view({ children: <p>El editor</p> })).not.toContain("El editor");
  });
});

describe("el menú abierto", () => {
  it("con un día en la dirección abre en ese, y Editar lo conserva", () => {
    const html = reader(view({ initialMenu: "semana", day: "mie" }));
    expect(words(html)).toContain("Miércoles, 880 kcal");
    expect(words(html)).toContain("Garbanzos");
    expect(html).toContain('href="/plantillas/semana?dia=mie"');
  });

  it("se lee: total, nota, comidas con kcal, alimentos con medida y gramos, y sus textos", () => {
    const html = reader(view({ initialMenu: "dia" }));
    const text = words(html);
    expect(text).toContain("1.820 kcal por día, suma parcial Con horarios ordenados.");
    expect(text).toContain("Desayuno 412 kcal Leche 1 taza 200 g Pan Tostado 50 g");
    expect(text).toContain("Cena Sopa a gusto");
    expect(text).toContain("Colación Elegí una, 120 kcal en promedio Fruta Yogur");
    expect(text).toContain("Recomendaciones Agua. Caminar.");
    expect(html).toMatch(/<a [^>]*href="\/plantillas\/dia"[^>]*>Editar<\/a>/);
  });

  it("lo que no se sabe no se muestra como 0", () => {
    const text = words(reader(view({ initialMenu: "texto" })));
    expect(text).toContain("Sin cantidades");
    expect(text).not.toMatch(/\b0 kcal/);
  });

  it("una semana abre en su primer día cargado, y Editar lleva a ese día", () => {
    const html = reader(view({ initialMenu: "semana" }));
    expect(html).toMatch(/role="radiogroup"[^>]*aria-label="Día de la semana"/);
    expect(html).toMatch(/aria-checked="true"[^>]*aria-label="Martes"|aria-label="Martes"[^>]*aria-checked="true"/);
    expect(html).toContain('aria-label="Lunes, sin cargar"');
    expect(words(html)).toContain("Martes, 912 kcal");
    expect(words(html)).toContain("Lentejas");
    expect(words(html)).not.toContain("Garbanzos");
    expect(html).toContain('href="/plantillas/semana?dia=mar"');
  });

  it("un día con algo sin contar lo dice, como el total", () => {
    const [week] = MENUS;
    const partial = { ...week!, days: week!.days!.map((day) => ({ ...day, partial: day.kcal !== null })) };
    expect(words(reader(view({ menus: [partial] })))).toContain("Martes, 912 kcal, suma parcial");
  });

  it("un borrador también muestra las notas de la profesional", () => {
    const draft = { ...MENUS[3]!, notes: "Con horarios fijos" };
    expect(words(reader(view({ menus: [draft] })))).toContain("para poder usarlo. Con horarios fijos");
  });

  it("uno sin terminar dice qué falta y su acción es terminarlo", () => {
    const draft = reader(view({ initialMenu: "borrador" }));
    expect(words(draft)).toContain("Borrador. Revisá los 7 avisos y publicalo para poder usarlo.");
    expect(draft).toMatch(/<a [^>]*href="\/plantillas\/borrador"[^>]*>Revisar borrador<\/a>/);
    const blank = reader(view({ initialMenu: "nuevo" }));
    expect(words(blank)).toContain("Sin comidas Agregá las comidas para poder usarlo.");
    expect(blank).toMatch(/>Agregar comidas<\/a>/);
  });

  it("no ofrece lo que todavía no existe", () => {
    expect(view({ initialMenu: "dia" })).not.toMatch(/Usar con un paciente|Ver como PDF|Importar un PDF/);
  });

  it("la lista y el menú se desenfocan arriba y abajo, donde sigue el contenido", () => {
    const html = view();
    expect(html.match(/class="edge-blur"/g)).toHaveLength(2);
    expect(html.match(/class="edge-blur edge-blur--bottom"/g)).toHaveLength(2);
  });

  it("el blur del borde es dibujo: no lo lee nadie", () => {
    for (const m of view().matchAll(/<div[^>]*class="[^"]*edge-blur[^"]*"[^>]*>/g)) expect(m[0]).toContain("aria-hidden");
  });
});
