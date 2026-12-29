import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params.current }));
vi.mock("./actions", () => ({ setFoodActiveAction: vi.fn() }));

import { FoodsList, type FoodRow } from "./foods-list";
import { FoodFacts } from "./food-facts";

const food = (id: string, name: string, extra: Partial<FoodRow> = {}): FoodRow => ({
  id,
  name,
  group: "FRUTAS",
  source: "SARA2",
  kcalPer100: 150,
  proteinPer100: 10,
  carbsPer100: 5,
  fatPer100: 10,
  alcoholPer100: null,
  fiberPer100: 2.5,
  sodiumMgPer100: null,
  active: true,
  ...extra,
});
const render = (foods: FoodRow[], url = "", shelf: string | null = null) => {
  params.current = new URLSearchParams(url);
  return renderToStaticMarkup(<FoodsList foods={foods} shelf={shelf} />);
};
const detail = (html: string) => /<div[^>]*role="region"[\s\S]*?Ver ficha completa/.exec(html)?.[0] ?? "";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeEach(() => {
  params.current = new URLSearchParams();
});

const tabs = (html: string) => [...html.matchAll(/<button[^>]*role="tab"[^>]*aria-selected="(\w+)"[^>]*>([\s\S]*?)<\/button>/g)].map((t) => [text(t[2]!).trim(), t[1] === "true"]);
const groups = (html: string) => [...html.matchAll(/data-group="([^"]+)"/g)].map((g) => g[1]);
const siblings = (html: string) => {
  const nav = /<nav aria-label="Grupos de [^"]*"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
  return [...nav.matchAll(/<button([^>]*)>([\s\S]*?)<\/button>/g)].map((b) => [text(b[2]!).trim(), b[1]!.includes('aria-current="true"')]);
};
const PANTRY = [
  food("a", "Banana"),
  food("b", "Pera"),
  food("c", "Brie", { group: "QUESOS" }),
  food("d", "Yogur natural", { group: "YOGURES" }),
  food("e", "Flan", { group: "LECHE_Y_POSTRES" }),
  food("f", "Té", { group: "INFUSIONES" }),
];

describe("los estantes", () => {
  it("se elige uno y se ven sus grupos, con cuántos tiene cada uno, sin listar alimentos", () => {
    const html = render(PANTRY);
    expect(tabs(html)).toEqual([["Frescos", true], ["Heladera", false], ["Bebidas", false]]);
    expect(html).toMatch(/data-group="FRUTAS"[^>]*aria-label="Frutas, 2 alimentos"/);
    expect(groups(html)).toEqual(["FRUTAS"]);
    expect(text(html)).toContain("6 alimentos");
    expect(html).not.toContain("data-food=");
  });

  it("empieza en el último estante que se usó", () => {
    const html = render(PANTRY, "", "Heladera");
    expect(tabs(html)).toEqual([["Frescos", false], ["Heladera", true], ["Bebidas", false]]);
    expect(groups(html)).toEqual(["LECHE_Y_POSTRES", "QUESOS", "YOGURES"]);
    expect(html).toMatch(/data-group="QUESOS"[^>]*aria-label="Quesos, 1 alimento"/);
  });

  it("si el que recuerda no existe o quedó vacío, empieza en el primero", () => {
    for (const shelf of ["Freezer", "Alacena", ""]) expect(groups(render(PANTRY, "", shelf))).toEqual(["FRUTAS"]);
  });

  it("un grupo desconocido también está, en su propio estante", () => {
    const html = render([food("a", "Nori", { group: "ALGAS" })]);
    expect(tabs(html)).toEqual([["Otros", true]]);
    expect(html).toContain('data-group="ALGAS"');
  });

  it("los inactivos no se cuentan y se pueden pedir; sin inactivos no hay botón", () => {
    const html = render([food("a", "Banana"), food("b", "Pera", { active: false })]);
    expect(text(html)).toContain("1 alimento ");
    expect(text(html)).toContain("1 fuera de tus planes");
    expect(render([food("a", "Banana")])).not.toContain("fuera de tus planes");
  });

  it("si están todos fuera de los planes, lo dice y se pueden ver", () => {
    const html = text(render([food("a", "Banana", { active: false })]));
    expect(html).toContain("Todos los alimentos están fuera de tus planes.");
    expect(html).toContain("1 fuera de tus planes");
  });
});

describe("pasar a otro grupo del mismo estante", () => {
  it("ofrece los del estante, en su orden, y dice en cuál se está", () => {
    expect(siblings(render(PANTRY, "grupo=QUESOS"))).toEqual([["Leche y postres", false], ["Quesos", true], ["Yogures", false]]);
  });

  it("el estante es el del grupo de la dirección, no el que recuerda", () => {
    const html = render(PANTRY, "grupo=QUESOS", "Bebidas");
    expect(html).toContain('<nav aria-label="Grupos de Heladera"');
  });

  it("un grupo sin alimentos en los planes no se ofrece, salvo que sea en el que se está", () => {
    const off = PANTRY.map((f) => (f.id === "d" ? { ...f, active: false } : f));
    expect(siblings(render(off, "grupo=QUESOS"))).toEqual([["Leche y postres", false], ["Quesos", true]]);
    expect(siblings(render(off, "grupo=YOGURES"))).toEqual([["Leche y postres", false], ["Quesos", false], ["Yogures", true]]);
  });

  it("si es el único del estante, no hay a dónde pasar", () => {
    expect(siblings(render(PANTRY, "grupo=FRUTAS"))).toEqual([]);
  });

  it("también con un alimento abierto; en los estantes y entre los inactivos, no", () => {
    expect(siblings(render(PANTRY, "alimento=c"))).toHaveLength(3);
    expect(siblings(render(PANTRY))).toEqual([]);
    expect(siblings(render([...PANTRY, food("z", "Ricota", { group: "QUESOS", active: false })], "grupo=QUESOS&inactivos=1"))).toEqual([]);
  });
});

describe("un grupo abierto", () => {
  it("lista todos los suyos, dice en qué cantidad están y ofrece volver", () => {
    const html = render(
      [...Array.from({ length: 200 }, (_, i) => food(`f${i}`, `Fruta ${i}`)), food("c", "Brie", { group: "QUESOS" })],
      "grupo=FRUTAS",
    );
    expect(html.match(/data-food=/g)).toHaveLength(200);
    expect(html).not.toContain('data-food="c"');
    expect(text(html)).toContain("200 alimentos");
    expect(html).toContain('aria-label="Volver a los estantes"');
    expect(text(html)).toContain("valores cada 100 g");
  });

  it("cada alimento dice en columnas su energía y sus macros", () => {
    const html = render([food("a", "Banana", { kcalPer100: 88.2, proteinPer100: 1.2, carbsPer100: 20, fatPer100: 0.2 }), food("b", "Té", { kcalPer100: 0.4 })], "grupo=FRUTAS");
    expect(text(/<thead[\s\S]*?<\/thead>/.exec(html)![0])).toMatch(/Alimento.*kcal.*Proteínas.*Carbohidratos.*Grasas/);
    const row = (id: string) => text(new RegExp(`<tr[^>]*>(?:(?!</tr>)[\\s\\S])*data-food="${id}"[\\s\\S]*?</tr>`).exec(html)![0]).trim();
    expect(row("a")).toBe("Banana 88 1,2 20,0 0,2");
    expect(row("b")).toMatch(/^Té &lt; 1 /);
  });

  it("se ordena desde los títulos de las columnas, y dice por cuál está", () => {
    const html = render([food("a", "Banana")], "grupo=FRUTAS");
    expect([...html.matchAll(/<th[^>]*aria-sort="(\w+)"/g)].map((t) => t[1])).toEqual(["ascending", "none", "none", "none", "none"]);
  });

  it("un grupo que no existe en la dirección deja en los estantes", () => {
    expect(render([food("a", "Banana")], "grupo=NADA")).not.toContain("data-food=");
  });
});

describe("un alimento abierto", () => {
  it("muestra su energía, macros y ficha", () => {
    const html = render([food("a", "Banana"), food("b", "Pera")], "alimento=a");
    const panel = detail(html);
    expect(panel).toContain('aria-label="Banana"');
    expect(panel).toContain('href="/alimentos/a"');
    expect(text(panel)).toMatch(/150 kcal en/);
    expect(text(panel)).toContain("60 % de la energía viene de grasas");
  });

  it("no repite el grupo si el título ya lo dice", () => {
    const html = render([food("a", "Banana")], "alimento=a");
    expect(/<h1[\s\S]*?<\/h1>/.exec(html)?.[0]).toContain("Frutas");
    expect(text(detail(html))).not.toContain("Frutas");
  });

  it("la fila dice que está abierta y cuál es su detalle", () => {
    const html = render([food("a", "Banana"), food("b", "Pera")], "alimento=a");
    const id = /<div[^>]*role="region"/.exec(html)?.[0].match(/ id="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toMatch(new RegExp(`data-food="a" aria-expanded="true" aria-controls="${id}"`));
    expect(html).toMatch(/data-food="b" aria-expanded="false"(?! aria-controls)/);
  });

  it("un dato que la tabla no informa dice «Sin dato», no 0", () => {
    const panel = text(detail(render([food("a", "Banana")], "alimento=a")));
    expect(panel).toMatch(/Fibra 2,5 g/);
    expect(panel).toMatch(/Sodio Sin dato/);
  });

  it("el alcohol tiene su barra solo si tiene", () => {
    expect(text(detail(render([food("a", "Vino", { alcoholPer100: 10 })], "alimento=a")))).toMatch(/Alcohol 10 g/);
    expect(text(detail(render([food("a", "Banana")], "alimento=a")))).not.toContain("Alcohol");
  });

  it("al volver de la ficha sigue abierto el mismo, en su grupo", () => {
    const html = render(
      Array.from({ length: 200 }, (_, i) => food(`f${i}`, `Alimento ${i}`)),
      "alimento=f100",
    );
    expect(detail(html)).toContain('aria-label="Alimento 100"');
    expect(html).toMatch(/data-food="f100" aria-expanded="true"/);
  });

  it("si es inactivo, vuelve entre los inactivos y lo dice con texto", () => {
    const html = render([food("a", "Banana"), food("b", "Pera", { active: false })], "alimento=b");
    expect(html).toMatch(/data-food="b" aria-expanded="true"/);
    expect(html).not.toContain('data-food="a"');
    expect(text(/<button[^>]*data-food="b"[\s\S]*?<\/button>/.exec(html)?.[0] ?? "")).toContain("Fuera de tus planes");
  });
});

describe("los inactivos", () => {
  it("se listan aparte, por grupo", () => {
    const html = render([food("a", "Banana"), food("b", "Pera", { active: false }), food("c", "Brie", { active: false, group: "QUESOS" })], "inactivos=1");
    expect(html.match(/data-food="[^"]+"/g)).toEqual(['data-food="b"', 'data-food="c"']);
    expect(text(html)).toContain("Ver los que usás");
  });
});

describe("FoodFacts en la ficha", () => {
  it("suma la cuenta de Atwater y avisa si no coincide con lo cargado", () => {
    const t = text(renderToStaticMarkup(<FoodFacts food={food("a", "Banana", { kcalPer100: 200 })} kcalPublished={148} />));
    expect(t).toContain("10 g × 9 = 90 kcal");
    expect(t).toContain("Total 150 kcal");
    expect(t).toContain("El desglose suma 150 kcal; el alimento tiene cargadas 200.");
    expect(t).toContain("La tabla publica 148 kcal cada 100 g.");
  });
});
