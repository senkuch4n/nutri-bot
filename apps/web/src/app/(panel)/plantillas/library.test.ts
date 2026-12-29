import { describe, expect, it } from "vitest";
import { dayInHref, editorHref, firstToShow, hrefWithMenu, menuInHref, stepTo } from "./library";

describe("la dirección", () => {
  it("lleva el menú abierto y se puede leer de vuelta, sin tocar lo demás", () => {
    const open = hrefWithMenu("https://numa.test/plantillas?x=1", "t 1");
    expect(open).toBe("https://numa.test/plantillas?x=1&menu=t+1");
    expect(menuInHref(open)).toBe("t 1");
    expect(hrefWithMenu(open, null)).toBe("https://numa.test/plantillas?x=1");
    expect(menuInHref("https://numa.test/plantillas")).toBeNull();
  });
  it("editando también dice qué menú es, y volver a la lista conserva el menú y el día", () => {
    const editing = `https://numa.test${editorHref("t 1", "WED")}`;
    expect(editing).toBe("https://numa.test/plantillas/t%201?dia=mie");
    expect([menuInHref(editing), dayInHref(editing)]).toEqual(["t 1", "WED"]);
    expect(hrefWithMenu(editing, "t 1", "WED")).toBe("https://numa.test/plantillas?dia=mie&menu=t+1");
    expect(editorHref("a", null)).toBe("/plantillas/a");
    // La otra sección no es un menú.
    expect(menuInHref("https://numa.test/plantillas/disenos")).toBeNull();
  });
  it("el día es del menú: al pasar a otro no se arrastra", () => {
    expect(hrefWithMenu("https://numa.test/plantillas?menu=a&dia=mie", "b")).toBe("https://numa.test/plantillas?menu=b");
    expect(dayInHref("https://numa.test/plantillas?menu=a&dia=nada")).toBeNull();
  });
});

describe("el teclado en la lista", () => {
  const ids = ["a", "b", "c"];
  it("las flechas van al de al lado y se quedan en las puntas; Inicio y Fin saltan", () => {
    expect(stepTo(ids, "a", "ArrowDown")).toBe("b");
    expect(stepTo(ids, "b", "ArrowUp")).toBe("a");
    expect(stepTo(ids, "c", "ArrowDown")).toBe("c");
    expect(stepTo(ids, "a", "ArrowUp")).toBe("a");
    expect(stepTo(ids, "b", "Home")).toBe("a");
    expect(stepTo(ids, "a", "End")).toBe("c");
  });
  it("si el elegido no está entre los resultados, empieza por el primero", () => {
    expect(stepTo(ids, "z", "ArrowDown")).toBe("a");
    expect(stepTo(ids, "z", "ArrowUp")).toBe("a");
  });
  it("otra tecla no es para la lista, y sin resultados no hay a dónde ir", () => {
    expect(stepTo(ids, "a", "x")).toBeNull();
    expect(stepTo([], "a", "ArrowDown")).toBeNull();
  });
});

describe("con cuál abre", () => {
  const menu = (id: string, kind: "DAY" | "WEEK" | "UNFINISHED", meals: number, optionsOnly = false) => ({ id, shape: { kind, optionsOnly }, meals: Array(meals).fill(null) });
  const first = (...menus: ReturnType<typeof menu>[]) => firstToShow(menus).id;
  it("el día completo con más comidas; si empatan, el que está antes", () => {
    expect(first(menu("dos", "DAY", 2), menu("cinco", "DAY", 5), menu("otro", "DAY", 5), menu("elegir", "DAY", 6, true), menu("semana", "WEEK", 6))).toBe("cinco");
  });
  it("sin un día completo, una semana antes que opciones sueltas, y uno sin terminar solo si no hay otro", () => {
    expect(first(menu("elegir", "DAY", 2, true), menu("semana", "WEEK", 5), menu("borrador", "UNFINISHED", 5))).toBe("semana");
    expect(first(menu("elegir", "DAY", 2, true), menu("borrador", "UNFINISHED", 5))).toBe("elegir");
    expect(first(menu("borrador", "UNFINISHED", 5))).toBe("borrador");
  });
});
