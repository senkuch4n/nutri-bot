import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const params = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => params.current }));
vi.mock("./actions", () => ({ setFoodActiveAction: vi.fn() }));

import { hrefWithItem, itemInHref } from "@/lib/use-open-item";
import { FoodFacts } from "./food-facts";
import type { FoodRow } from "./food-item";
import { FoodsView } from "./foods-view";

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
const render = (foods: FoodRow[], url = "") => {
  params.current = new URLSearchParams(url);
  return renderToStaticMarkup(<FoodsView foods={foods} />);
};
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const reader = (html: string) => /<article[\s\S]*<\/article>/.exec(html)![0];
const title = (html: string) => text(/<h2[\s\S]*?<\/h2>/.exec(html)![0]);
const rows = (html: string) => [...html.matchAll(/<div[^>]*role="option"[^>]*aria-selected="(\w+)"[^>]*>([\s\S]*?)<\/div>/g)].map((r) => [text(r[2]!), r[1] === "true"]);

beforeEach(() => {
  params.current = new URLSearchParams();
});

describe("la lista", () => {
  const PANTRY = [food("c", "Brie", { group: "QUESOS", kcalPer100: 334 }), food("a", "Banana"), food("b", "Pera, cruda"), food("d", "Té", { group: "INFUSIONES", kcalPer100: 0.4 })];

  it("va por estante y grupo, con las kcal de cada uno", () => {
    const html = render(PANTRY);
    expect(rows(html).map(([row]) => row)).toEqual(["Banana 150", "Pera , cruda 150", "Brie 334", "Té 0,4"]);
    expect([...html.matchAll(/class="food-group">([\s\S]*?)<\/p>/g)].map((g) => text(g[1]!))).toEqual(["Frutas 2", "Quesos 1", "Infusiones 1"]);
  });

  it("ofrece solo los estantes que tienen algo", () => {
    const group = /aria-label="Estante"[\s\S]*?<\/div>/.exec(render(PANTRY))![0];
    expect([...group.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((b) => b[1])).toEqual(["Todos", "Frescos", "Heladera", "Bebidas"]);
  });

  it("un grupo desconocido también está", () => {
    expect(rows(render([food("a", "Nori", { group: "ALGAS" })]))).toEqual([["Nori 150", true]]);
  });

  it("los que están fuera de los planes lo dicen y se cuentan; si no hay, no se ofrece verlos", () => {
    const html = render([food("a", "Banana"), food("b", "Pera", { active: false })]);
    expect(rows(html)[1]![0]).toBe("Pera Fuera de tus planes 150");
    expect(text(html)).toContain("1 fuera de tus planes");
    expect(text(render([food("a", "Banana")]))).not.toContain("fuera de tus planes");
  });
});

describe("la ficha", () => {
  it("abre el de la dirección; sin ninguno, o con uno que no existe, el primero", () => {
    const foods = [food("a", "Banana"), food("b", "Pera")];
    expect(title(render(foods, "alimento=b"))).toBe("Pera");
    expect(rows(render(foods, "alimento=b"))).toEqual([["Banana 150", false], ["Pera 150", true]]);
    expect(title(render(foods))).toBe("Banana");
    expect(title(render(foods, "alimento=nada"))).toBe("Banana");
  });

  it("dice en palabras de dónde vienen las calorías, y destaca esos macros", () => {
    const html = reader(render([food("a", "Banana")]));
    expect(text(html)).toContain("Sus calorías vienen sobre todo de las grasas.");
    expect(text(html)).toMatch(/Proteínas 27 % 10 g Carbohidratos 13 % 5 g Grasas 60 % 10 g/);
    expect([...html.matchAll(/data-main="">\s*<dt>(\w+)/g)].map((m) => m[1])).toEqual(["Grasas"]);
    expect(html).toContain('href="/alimentos/a"');
  });

  it("el alcohol aparece solo si tiene", () => {
    expect(text(reader(render([food("a", "Vino", { alcoholPer100: 10 })])))).toMatch(/Alcohol \d+ % 10 g/);
    expect(text(reader(render([food("a", "Banana")])))).not.toContain("Alcohol");
  });

  it("un dato que la tabla no informa dice «Sin dato», no 0", () => {
    const panel = text(reader(render([food("a", "Banana")])));
    expect(panel).toContain("Fibra 2,5 g");
    expect(panel).toContain("Sodio Sin dato");
  });

  it("ofrece las otras formas del mismo alimento", () => {
    const html = text(reader(render([food("a", "Pera, cruda"), food("b", "Pera, en almíbar", { kcalPer100: 74 }), food("c", "Uva")])));
    expect(html).toContain("Otras formas de pera en almíbar 74 kcal");
    expect(text(reader(render([food("c", "Uva")])))).not.toContain("Otras formas");
  });
});

describe("la dirección", () => {
  it("dice cuál está abierto y conserva lo demás", () => {
    const href = hrefWithItem("https://numa.test/alimentos?x=1", "alimento", "a b");
    expect(itemInHref(href, "alimento")).toBe("a b");
    expect(hrefWithItem(href, "alimento", null)).toBe("https://numa.test/alimentos?x=1");
  });
});

describe("FoodFacts en la ficha completa", () => {
  it("suma la cuenta de Atwater y avisa si no coincide con lo cargado", () => {
    const t = text(renderToStaticMarkup(<FoodFacts food={food("a", "Banana", { kcalPer100: 200 })} kcalPublished={148} />));
    expect(t).toContain("10 g × 9 = 90 kcal");
    expect(t).toContain("Total 150 kcal");
    expect(t).toContain("El desglose suma 150 kcal; el alimento tiene cargadas 200.");
    expect(t).toContain("La tabla publica 148 kcal cada 100 g.");
  });
});
