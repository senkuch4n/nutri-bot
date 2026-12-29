import { describe, expect, it } from "vitest";
import { dayText, foundIn, listTitle, mealText, menuAbout, menuPending, menuUnit, type MenuMeal, type MenuView } from "./menu-view";

const serving = (names: string[], kcal: number | null = 100, partial = false) => ({
  kcal, partial, foods: names.map((name) => ({ id: name, name, note: null, amount: null, grams: null })),
});
const meal = (name: string, servings: MenuMeal["servings"], extra: Partial<MenuMeal> = {}): MenuMeal => ({ id: name, name, perDay: servings.length > 1, options: false, servings, ...extra });
const menu = (extra: Partial<MenuView> = {}, shape: Partial<MenuView["shape"]> = {}): MenuView => ({
  id: "m", title: "Descenso", notes: null, draft: false, imported: false, notices: 0, searchText: "", texts: [], firstDay: "MON", days: null,
  meals: [meal("Desayuno", [serving(["Leche"])]), meal("Cena", [serving(["Merluza"])])],
  shape: { kind: "DAY", weekly: false, optionsOnly: false, kcal: 200, partial: false, missing: null, ...shape },
  ...extra,
});

describe("lo que dice la lista de cada menú", () => {
  it("nada, si es lo de siempre; si no, cómo se lee el número", () => {
    expect(menuAbout(menu())).toBe("");
    expect(menuAbout(menu({ imported: true }, { weekly: true }))).toBe("");
    expect(menuAbout(menu({}, { optionsOnly: true }))).toBe("Kcal en promedio");
    expect(menuAbout(menu({}, { partial: true }))).toBe("Suma parcial");
    expect(menuAbout(menu({}, { optionsOnly: true, partial: true }))).toBe("Kcal en promedio, suma parcial");
  });

  it("uno sin terminar dice qué le falta", () => {
    expect(menuAbout(menu({ draft: true, imported: true }))).toBe("");
    expect(menuAbout(menu({ meals: [] }, { kcal: null, missing: "MEALS" }))).toBe("Sin comidas");
    expect(menuAbout(menu({}, { kcal: null, missing: "FOODS" }))).toBe("Sin alimentos");
  });

  it("el nombre no repite el grupo, y nunca queda vacío", () => {
    expect(listTitle(menu({ title: "Sin TACC, semana completa" }, { kind: "WEEK" }))).toBe("Sin TACC");
    expect(listTitle(menu({ title: "Sin TACC, semana completa" }))).toBe("Sin TACC, semana completa");
    expect(listTitle(menu({ title: ", semana completa" }, { kind: "WEEK" }))).toBe(", semana completa");
  });
});

describe("lo que dice el menú abierto", () => {
  it("de qué es el número grande, y si la suma no cuenta todo", () => {
    expect(menuUnit(menu())).toBe("kcal por día");
    expect(menuUnit(menu({}, { weekly: true, partial: true }))).toBe("kcal por día en promedio, suma parcial");
  });

  it("lo que falta para poder usarlo; nada si ya se puede", () => {
    expect(menuPending(menu({ draft: true, notes: "Nota", notices: 3 }))).toBe("Revisá los 3 avisos y publicalo para poder usarlo.");
    expect(menuPending(menu({ draft: true, notices: 1 }))).toBe("Revisá el aviso y publicalo para poder usarlo.");
    expect(menuPending(menu({ draft: true }))).toBe("Revisalo y publicalo para poder usarlo.");
    expect(menuPending(menu({}, { missing: "MEALS" }))).toBe("Agregá las comidas para poder usarlo.");
    expect(menuPending(menu({ notes: "Con horarios" }))).toBeNull();
  });

  it("las kcal de una comida; de una para elegir, el promedio; si no se saben, nada", () => {
    const [every] = [meal("Cena", [])];
    expect(mealText(every!, serving(["Sopa"], 412.4))).toBe("412 kcal");
    expect(mealText(every!, serving(["Sopa"], 412, true))).toBe("412 kcal, suma parcial");
    expect(mealText(every!, serving(["Sopa"], null))).toBeNull();
    const choose = meal("Merienda", [], { options: true });
    expect(mealText(choose, serving(["A", "B"], 210))).toBe("Elegí una, 210 kcal en promedio");
    expect(mealText(choose, serving(["A", "B"], 210, true))).toBe("Elegí una, 210 kcal en promedio, suma parcial");
    expect(mealText(choose, serving(["A", "B"], null))).toBe("Elegí una");
    // Con una sola no hay nada que elegir ni que promediar.
    expect(mealText(choose, serving(["A"], 210, true))).toBe("210 kcal, suma parcial");
    expect(mealText(choose, serving(["A"], null))).toBeNull();
  });

  it("un día sin cargar lo dice, y uno sin cantidades no vale 0", () => {
    const week = menu({
      meals: [meal("Desayuno", [serving(["Leche"])]), meal("Cena", [serving(["Sopa"]), serving(["Té"], null), ...Array.from({ length: 5 }, () => serving([], null))])],
      days: [{ kcal: 1500, partial: false }, { kcal: null, partial: false }, ...Array.from({ length: 5 }, () => ({ kcal: null, partial: false }))],
    }, { weekly: true });
    expect(dayText(week, "MON")).toBeNull();
    expect(dayText(week, "TUE")).toBe("Martes, sin cantidades");
    expect(dayText(week, "WED")).toBe("Miércoles, sin cargar");
  });
});

describe("foundIn", () => {
  const week = menu({
    title: "Vegetariana",
    meals: [meal("Desayuno", [serving(["Leche"])]), meal("Almuerzo", [serving(["Lentejas hervidas", "Arroz"]), serving(["Garbanzos"])])],
  });
  it("dice en qué comida (y qué día) está lo que se buscó", () => {
    expect(foundIn(week, "LENTEJÁS")).toBe("Almuerzo del lunes: lentejas hervidas");
    expect(foundIn(week, "vegetariana garban")).toBe("Almuerzo del martes: garbanzos");
    expect(foundIn(week, "leche")).toBe("Desayuno: leche");
  });
  it("si alcanza con el nombre, o no está en un alimento, no agrega nada", () => {
    expect(foundIn(week, "vege")).toBeNull();
    expect(foundIn(week, "")).toBeNull();
    expect(foundIn(week, "almuerzo")).toBeNull();
  });
});
