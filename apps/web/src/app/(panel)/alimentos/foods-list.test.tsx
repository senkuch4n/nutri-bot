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
const render = (foods: FoodRow[]) => renderToStaticMarkup(<FoodsList foods={foods} />);
const detail = (html: string) => /<section[\s\S]*<\/section>/.exec(html)?.[0] ?? "";
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

beforeEach(() => {
  params.current = new URLSearchParams();
});

describe("FoodsList", () => {
  it("arranca con el primero elegido y muestra su energía, macros y ficha", () => {
    const panel = detail(render([food("a", "Banana"), food("b", "Pera")]));
    expect(panel).toContain('aria-label="Banana"');
    expect(panel).toContain('href="/alimentos/a"');
    expect(text(panel)).toContain("150 kcal");
    expect(text(panel)).toContain("60 % de la energía viene de grasas");
  });

  it("dice en qué cantidad está cada kcal: la lista cada 100 g, el detalle en la porción", () => {
    const html = render([food("a", "Banana")]);
    expect(text(html.replace(detail(html), ""))).toContain("cada 100 g");
    expect(text(detail(html))).toMatch(/150 kcal en una porción de/);
  });

  it("un dato que la tabla no informa dice «Sin dato», no 0", () => {
    const panel = text(detail(render([food("a", "Banana")])));
    expect(panel).toMatch(/Fibra 2,5 g/);
    expect(panel).toMatch(/Sodio Sin dato/);
  });

  it("al volver de la ficha sigue elegido el mismo, aunque esté más abajo que las primeras filas", () => {
    params.current = new URLSearchParams("alimento=f100");
    const html = render(Array.from({ length: 200 }, (_, i) => food(`f${i}`, `Alimento ${i}`)));
    expect(detail(html)).toContain('aria-label="Alimento 100"');
    expect(html).toMatch(/data-food="f100" aria-pressed="true"/);
  });

  it("dibuja de a tandas, pero cuenta todos", () => {
    const html = render(Array.from({ length: 200 }, (_, i) => food(`f${i}`, `Alimento ${i}`)));
    expect(html.match(/data-food=/g)).toHaveLength(60);
    expect(text(html)).toContain("200 alimentos");
  });

  it("los inactivos no se listan y se pueden pedir; sin inactivos no hay botón", () => {
    const html = render([food("a", "Banana"), food("b", "Pera", { active: false })]);
    expect(html).not.toContain('data-food="b"');
    expect(html).toContain("Ver inactivos (1)");
    expect(render([food("a", "Banana")])).not.toContain("inactivos");
  });
});

describe("FoodFacts en la ficha", () => {
  it("suma la cuenta de Atwater y avisa si no coincide con lo cargado", () => {
    const t = text(renderToStaticMarkup(<FoodFacts breakdown food={food("a", "Banana", { kcalPer100: 200 })} kcalPublished={148} />));
    expect(t).toContain("10 g × 9 = 90 kcal");
    expect(t).toContain("Total 150 kcal");
    expect(t).toContain("El desglose suma 150 kcal; el alimento tiene cargadas 200.");
    expect(t).toContain("La tabla publica 148 kcal cada 100 g.");
  });
});
