import { describe, expect, it } from "vitest";
import type { Macros } from "./nutrition";
import { computeWeeklyTotals, type Weekday } from "./weekly-menu";
import {
  describePlanColumn, describePlanShape, filterPlans, formatPlanKcal, groupPlans, planEditedText, planFigure, planKcalUnit,
  planMealShapes, planScales, planSearchText, planShape, planTrack, shortMealNames, type PlanShapeItem, type PlanShapeMeal, type PlanShapeSource,
} from "./plan-shape";

const kcal = (value: number): Macros => ({ kcal: value, protein: 0, carbs: 0, fat: 0, fiber: 0 });
let uid = 0;
const item = (value: number | null, weekday: Weekday | null = null, extra: Partial<PlanShapeItem> = {}): PlanShapeItem => ({
  id: `i${++uid}`, weekday, macros: value === null ? null : kcal(value), ...extra,
});
const meal = (name: string, items: PlanShapeItem[], extra: Partial<PlanShapeMeal> = {}): PlanShapeMeal => ({
  id: name, name, mode: "EVERY_DAY", isOptions: false, items, ...extra,
});
const shape = (meals: PlanShapeMeal[], status: PlanShapeSource["status"] = "PUBLISHED") => planShape({ status, meals });

describe("planShape", () => {
  it("un día: las kcal de cada comida en su orden y el total que calcula la app, no la suma de lo redondeado", () => {
    const meals = [meal("Desayuno", [item(100.4)]), meal("Almuerzo", [item(200.4)]), meal("Cena", [item(300.4)])];
    const s = shape(meals);
    expect(s).toMatchObject({ kind: "DAY", weekly: false, missing: null, partial: false });
    expect(s.days).toHaveLength(1);
    expect(s.days[0]!.meals.map((m) => [m.name, m.kcal])).toEqual([["Desayuno", 100.4], ["Almuerzo", 200.4], ["Cena", 300.4]]);
    expect(s.kcal).toBe(601.2);
    expect(s.kcal).toBe(computeWeeklyTotals(meals).days.MON.macros.kcal);
    expect(formatPlanKcal(s.kcal!)).toBe("601");
  });

  it("semana: siete días, y el promedio es el de los días cargados", () => {
    const meals = [
      meal("Desayuno", [item(300)]),
      meal("Almuerzo", [item(500, "MON"), item(700, "TUE")], { mode: "PER_DAY" }),
    ];
    const s = shape(meals);
    expect(s).toMatchObject({ kind: "WEEK", weekly: true, kcal: 900 });
    expect(s.kcal).toBe(computeWeeklyTotals(meals).weeklyAverage!.kcal);
    expect(s.days.map((d) => d.weekday)).toEqual(["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]);
    expect(s.days.map((d) => d.kcal)).toEqual([800, 1000, null, null, null, null, null]);
    // Un día sin cargar no dibuja las comidas que se repiten.
    expect(s.days[2]!.meals).toEqual([]);
  });

  it("para elegir: cada comida vale el promedio de sus opciones con cantidades", () => {
    const s = shape([meal("Merienda", [item(100), item(200), item(null)], { isOptions: true })]);
    expect(s).toMatchObject({ kind: "OPTIONS", kcal: 150, partial: false });
    expect(s.days[0]!.meals[0]).toMatchObject({ kcal: 150, options: { counted: 2, total: 3 } });
  });

  it("un día con una comida para elegir sigue siendo un día", () => {
    expect(shape([meal("Almuerzo", [item(500)]), meal("Colación", [item(100)], { isOptions: true })]).kind).toBe("DAY");
  });

  it("el texto libre no tiene kcal, que no es lo mismo que cero, y la suma queda marcada como parcial", () => {
    const s = shape([meal("Desayuno", [item(null)]), meal("Agua", [item(0)]), meal("Cena", [item(400)])]);
    expect(s.days[0]!.meals.map((m) => m.kcal)).toEqual([null, 0, 400]);
    expect(s).toMatchObject({ kcal: 400, partial: true });
    expect(shape([meal("Cena", [item(400), item(null)])]).partial).toBe(true);
    expect(shape([meal("Cena", [item(400, null, { incomplete: true })])]).partial).toBe(true);
  });

  it("solo texto libre: sin kcal en ningún lado", () => {
    const s = shape([meal("Cena", [item(null)])]);
    expect(s).toMatchObject({ kind: "DAY", kcal: null, missing: "QUANTITIES", partial: false });
    expect(s.days[0]!.kcal).toBeNull();
  });

  it("una receta sin ningún ingrediente contado no vale 0: no se sabe", () => {
    const empty = meal("Cena", [item(0, null, { incomplete: true })]);
    const s = shape([empty]);
    expect(s).toMatchObject({ kcal: null, missing: "QUANTITIES" });
    expect(describePlanShape(s)).toBe("Sin cantidades. Cena sin kcal");
    const withLunch = shape([meal("Almuerzo", [item(400)]), empty]);
    expect(withLunch).toMatchObject({ kcal: 400, partial: true });
    expect(withLunch.days[0]!.meals[1]!.kcal).toBeNull();
    // Entre opciones, tampoco baja el promedio.
    expect(shape([meal("Cena", [item(300), item(0, null, { incomplete: true })], { isOptions: true })]).kcal).toBe(300);
  });

  it("la suma parcial es la del día: no la marca lo que falta en otro", () => {
    const s = shape([meal("Cena", [item(400, "MON"), item(300, "TUE"), item(null, "TUE")], { mode: "PER_DAY" })]);
    expect(s.partial).toBe(true);
    expect(s.days.slice(0, 3).map((d) => d.partial)).toEqual([false, true, false]);
  });

  it("con una comida fija cargada y ningún día, no hay kcal que mostrar", () => {
    expect(shape([meal("Almuerzo", [], { mode: "PER_DAY" }), meal("Desayuno", [item(300)])]))
      .toMatchObject({ kind: "UNFINISHED", missing: "DAYS", kcal: null });
  });

  it("para terminar: borradores y plantillas sin comidas, sin alimentos o sin ningún día", () => {
    const perDay = { mode: "PER_DAY" } as const;
    expect(shape([])).toMatchObject({ kind: "UNFINISHED", missing: "MEALS", kcal: null });
    expect(shape([meal("Desayuno", [], perDay)])).toMatchObject({ kind: "UNFINISHED", missing: "FOODS", kcal: null });
    // La plantilla nueva a la que solo le cargaron las colaciones.
    expect(shape([meal("Desayuno", [], perDay), meal("Colaciones", [item(100)], { isOptions: true })]))
      .toMatchObject({ kind: "UNFINISHED", missing: "DAYS", kcal: null });
    expect(shape([meal("Cena", [item(400)])], "DRAFT")).toMatchObject({ kind: "UNFINISHED", missing: null, kcal: 400 });
  });
});

describe("columnas", () => {
  const macros = (kcalValue: number, protein: number, carbs: number, fat: number): Macros => ({ kcal: kcalValue, protein, carbs, fat, fiber: 1 });
  const food = (m: Macros | null, extra: Partial<PlanShapeItem> = {}): PlanShapeItem => ({ id: `f${++uid}`, weekday: null, macros: m, ...extra });
  const [EGG, OIL] = [macros(80, 10, 10, 0), macros(180, 0, 0, 20)];

  it("cada comida dice de qué macros sale su energía (4, 4 y 9 kcal por gramo), y las partes suman uno", () => {
    const lunch = shape([meal("Almuerzo", [food(EGG), food(OIL)])]).days[0]!.meals[0]!;
    expect(lunch.macros).toMatchObject({ protein: 10, carbs: 10, fat: 20 });
    expect(lunch.shares!.protein).toBeCloseTo(40 / 260);
    expect(lunch.shares!.carbs).toBeCloseTo(40 / 260);
    expect(lunch.shares!.fat).toBeCloseTo(180 / 260);
  });

  it("el día reparte la energía de todas sus comidas, y la semana promedia los días cargados", () => {
    const day = shape([meal("Desayuno", [food(EGG)]), meal("Cena", [food(OIL)])]);
    expect(day.days[0]!.macros).toMatchObject({ kcal: 260, protein: 10, fat: 20 });
    expect(day.days[0]!.shares!.fat).toBeCloseTo(180 / 260);
    const week = shape([meal("Cena", [food(EGG, { weekday: "MON" }), food(OIL, { weekday: "TUE" })], { mode: "PER_DAY" })]);
    expect(planFigure(week, "MON").macros).toMatchObject({ kcal: 80, protein: 10 });
    expect(planFigure(week, null).macros).toMatchObject({ kcal: 130, protein: 5, fat: 10 });
    expect(week.days[2]).toMatchObject({ kcal: null, macros: null, shares: null });
  });

  it("lo que no se sabe no entra en el reparto: queda aparte, con el largo de su texto", () => {
    const [dinner, snack] = shape([
      meal("Cena", [food(EGG), food(null, { text: "Ensalada" })]), meal("Colación", [food(null, { text: "Una fruta" })]),
    ]).days[0]!.meals;
    expect(dinner).toMatchObject({ kcal: 80, partial: true, lines: [8], shares: { protein: 0.5, carbs: 0.5, fat: 0 } });
    expect(snack).toMatchObject({ kcal: null, macros: null, shares: null, partial: false, lines: [9] });
  });

  it("0 kcal de verdad no tiene reparto, y tampoco lo que no tiene macros", () => {
    const [water, wine] = shape([meal("Agua", [food(macros(0, 0, 0, 0))]), meal("Vino", [food(macros(120, 0, 0, 0))])]).days[0]!.meals;
    expect(water).toMatchObject({ kcal: 0, shares: null });
    expect(wine).toMatchObject({ kcal: 120, shares: null });
  });

  it("para elegir una: cada opción por separado, el rango y el promedio", () => {
    const m = shape([meal("Merienda", [food(EGG), food(OIL), food(null, { text: "Mate" })], { isOptions: true })]).days[0]!.meals[0]!;
    expect(m).toMatchObject({ kcal: 130, range: { min: 80, max: 180 }, macros: { protein: 5, fat: 10 } });
    expect(m.choices!.map((c) => [c.kcal, c.lines])).toEqual([[80, []], [180, []], [null, [4]]]);
    expect(m.choices![1]!.shares).toEqual({ protein: 0, carbs: 0, fat: 1, alcohol: 0 });
    // Con una sola no hay nada que elegir.
    expect(shape([meal("Merienda", [food(EGG)], { isOptions: true })]).days[0]!.meals[0]).toMatchObject({ choices: null, range: null });
  });

  it("opciones que se redondean igual no son un rango", () => {
    const m = shape([meal("Merienda", [item(100.2), item(100.4)], { isOptions: true })]).days[0]!.meals[0]!;
    expect(m.range).toBeNull();
    expect(describePlanColumn("Merienda", m)).toMatch(/^Merienda, elegí una de 2, 100 kcal,/);
    expect(shape([meal("Merienda", [item(100.4), item(100.6)], { isOptions: true })]).days[0]!.meals[0]!.range).toEqual({ min: 100.4, max: 100.6 });
  });

  it("un día con todas las comidas vacías las muestra igual", () => {
    const s = shape([meal("Desayuno", []), meal("Cena", [])]);
    expect(s).toMatchObject({ missing: "FOODS", kcal: null });
    expect(s.days[0]!.meals.map((m) => [m.name, m.empty])).toEqual([["Desayuno", true], ["Cena", true]]);
    expect(describePlanShape(s)).toBe("Sin alimentos");
  });

  it("el alcohol tiene su parte de la energía, con las mismas cuentas que los macros", () => {
    const wine = (weekday: Weekday | null = null) => food(macros(150, 0, 2, 0), { alcohol: 20, weekday });
    const [dinner, choose] = shape([meal("Cena", [food(EGG), wine()]), meal("Para elegir", [food(EGG), wine()], { isOptions: true })]).days[0]!.meals;
    expect(dinner!.alcohol).toBe(20);
    expect(dinner!.shares!.alcohol).toBeCloseTo(140 / (40 + 48 + 140));
    expect(choose!.alcohol).toBe(10);
    expect(choose!.choices!.map((c) => c.alcohol)).toEqual([0, 20]);
    const week = shape([meal("Cena", [wine("MON"), food(EGG, { weekday: "TUE" })], { mode: "PER_DAY" })]);
    expect(week.days.slice(0, 3).map((d) => d.alcohol)).toEqual([20, 0, 0]);
    expect(describePlanColumn("Lunes", week.days[0]!)).toContain(", grasas 0 g, alcohol 20 g");
    expect(describePlanColumn("Martes", week.days[1]!)).not.toContain("alcohol");
  });

  it("una comida sin alimentos tiene su lugar vacío, y no se lee en el resumen", () => {
    const s = shape([meal("Desayuno", [food(EGG)]), meal("Cena", [])]);
    expect(s.days[0]!.meals[1]).toMatchObject({ name: "Cena", empty: true, kcal: null, lines: [] });
    expect(describePlanShape(s)).toBe("80 kcal por día. Desayuno 80");
  });

  it("las comidas de un día sin cargar se pueden ver igual, para completarlo", () => {
    const meals = [meal("Desayuno", [food(EGG)]), meal("Cena", [food(OIL, { weekday: "MON" })], { mode: "PER_DAY" })];
    expect(planMealShapes(meals, "TUE").map((m) => [m.name, m.kcal, m.empty])).toEqual([["Desayuno", 80, false], ["Cena", null, true]]);
  });

  it("la columna dicha en palabras", () => {
    const meals = shape([
      meal("Almuerzo", [food(EGG), food(null)]), meal("Merienda", [food(EGG), food(OIL)], { isOptions: true }), meal("Cena", [food(null)]), meal("Colación", []),
    ]).days[0]!.meals;
    expect(meals.map((m) => describePlanColumn(m.name, m))).toEqual([
      "Almuerzo, 80 kcal, suma parcial, proteínas 10 g, carbohidratos 10 g, grasas 0 g",
      "Merienda, elegí una de 2, de 80 a 180 kcal, 130 en promedio, proteínas 5 g, carbohidratos 5 g, grasas 10 g",
      "Cena, sin kcal",
      "Colación, sin alimentos",
    ]);
    const week = shape([meal("Cena", [food(EGG, { weekday: "MON" })], { mode: "PER_DAY" })]);
    expect(describePlanColumn("Lunes", week.days[0]!)).toBe("Lunes, 80 kcal, proteínas 10 g, carbohidratos 10 g, grasas 0 g");
    expect(describePlanColumn("Martes", week.days[1]!)).toBe("Martes, sin cargar");
  });

  it("en la plantilla abierta la columna más alta llega al 85 % del riel, sea de cuántas kcal sea", () => {
    expect(449 / planTrack([198, null, 449])).toBeCloseTo(0.85);
    expect(1650 / planTrack([1650, 1200])).toBeCloseTo(0.85);
    // Sin nada que medir no divide por cero.
    expect(planTrack([])).toBeGreaterThan(0);
    expect(planTrack([null, 0])).toBeGreaterThan(0);
  });

  it("un nombre largo se acorta sin las palabras de enlace, si se sigue distinguiendo de los otros", () => {
    expect(shortMealNames(["Desayuno", "Colación de la mañana", "Colación de la noche", "Post entrenamiento"]))
      .toEqual(["Desayuno", "Colación mañana", "Colación noche", "Post entrenamiento"]);
    expect(shortMealNames(["Vianda para el trabajo", "Vianda del trabajo"])).toEqual(["Vianda para el trabajo", "Vianda del trabajo"]);
    expect(shortMealNames(["A la tarde", "De la"])).toEqual(["A la tarde", "De la"]);
  });
});

describe("textos de la forma", () => {
  it("la unidad dice de qué es el número", () => {
    expect(planKcalUnit(shape([meal("Cena", [item(400)])]))).toBe("kcal por día");
    expect(planKcalUnit(shape([meal("Cena", [item(400, "MON")], { mode: "PER_DAY" })]))).toBe("kcal por día en promedio");
    expect(planKcalUnit(shape([meal("Cena", [item(400)], { isOptions: true })]))).toBe("kcal en promedio");
    // Un borrador se lee según lo que tiene, no según su estante.
    expect(planKcalUnit(shape([meal("Cena", [item(400)], { isOptions: true })], "DRAFT"))).toBe("kcal en promedio");
  });

  it("describe un día con el nombre y las kcal de cada comida", () => {
    expect(describePlanShape(shape([
      meal("Desayuno", [item(1300.4)]), meal("Cena", [item(null)]), meal("Colación", [item(100), item(200)], { isOptions: true }),
    ]))).toBe("1.450 kcal por día, suma parcial. Desayuno 1.300, Cena sin kcal, Colación 150 en promedio (a elegir entre 2)");
  });

  it("describe una semana con sus comidas y las kcal de cada día", () => {
    expect(describePlanShape(shape([
      meal("Desayuno", [item(300)]), meal("Almuerzo", [item(500, "MON"), item(null, "TUE")], { mode: "PER_DAY" }),
    ]))).toBe(
      "550 kcal por día en promedio, suma parcial. Desayuno, Almuerzo. Lunes 800, martes 300, miércoles sin cargar, jueves sin cargar, viernes sin cargar, sábado sin cargar, domingo sin cargar",
    );
  });

  it("dice qué falta cuando no hay kcal", () => {
    expect(describePlanShape(shape([]))).toBe("Sin comidas");
    expect(describePlanShape(shape([meal("Cena", [])]))).toBe("Sin alimentos");
    expect(describePlanShape(shape([meal("Cena", [item(null)])]))).toBe("Sin cantidades. Cena sin kcal");
  });
});

describe("planFigure", () => {
  const week = shape([
    meal("Desayuno", [item(300)]), meal("Almuerzo", [item(500, "MON"), item(700.4, "WED")], { mode: "PER_DAY" }),
  ]);

  it("la plantilla entera: su total y la unidad, o lo que falta", () => {
    expect(planFigure(shape([meal("Cena", [item(400), item(null)])]), null)).toMatchObject({ kcal: 400, text: "kcal por día", partial: true });
    expect(planFigure(week, null)).toMatchObject({ kcal: week.kcal, text: "kcal por día en promedio", partial: false });
    expect(planFigure(shape([]), null)).toEqual({ kcal: null, macros: null, text: "Sin comidas", partial: false });
  });

  it("un día de la semana: lo de ese día, y el promedio al lado", () => {
    expect(planFigure(week, "WED")).toMatchObject({ kcal: 1000.4, text: "kcal el miércoles, 900 en promedio", partial: false });
    expect(planFigure(week, "TUE")).toEqual({ kcal: null, macros: null, text: "Sin cargar el martes. 900 kcal por día en promedio", partial: false });
  });

  it("un día sin kcal dice por qué", () => {
    const perDay = { mode: "PER_DAY" } as const;
    expect(planFigure(shape([meal("Cena", [item(null, "MON"), item(500, "TUE")], perDay)]), "MON").text)
      .toBe("Sin cantidades el lunes. 250 kcal por día en promedio");
    expect(planFigure(shape([meal("Cena", [item(null, "MON")], perDay)]), "MON").text).toBe("Sin cantidades");
    expect(planFigure(shape([meal("Cena", [], perDay)]), "MON").text).toBe("Sin alimentos");
  });
});

describe("planEditedText", () => {
  const now = new Date("2026-12-27T15:00:00Z");
  it("dice el día en la zona del consultorio, y el año si no es este", () => {
    expect(planEditedText(new Date("2026-12-26T01:00:00Z"), "America/Argentina/Buenos_Aires", now)).toBe("Editada el 25 dic");
    expect(planEditedText(new Date("2025-03-04T15:00:00Z"), "America/Argentina/Buenos_Aires", now)).toBe("Editada el 4 de mar de 2025");
  });
});

describe("la biblioteca", () => {
  const plan = (title: string, meals: PlanShapeMeal[], extra: { day?: number; status?: PlanShapeSource["status"] } = {}) => ({
    title, shape: shape(meals, extra.status), updatedAt: new Date(Date.UTC(2026, 0, extra.day ?? 1)),
    searchText: planSearchText({ title, notes: null, meals: [], foods: [] }),
  });
  const day = (value: number | null) => [meal("Cena", [item(value)])];

  it("una escala para las comidas y otra para los días enteros: la de la columna más alta de cada tipo", () => {
    const week = plan("Semana", [meal("Cena", [item(500, "MON"), item(2500, "TUE")], { mode: "PER_DAY" })]);
    const options = plan("Opciones", [meal("Cena", [item(100), item(900)], { isOptions: true })]);
    expect(planScales([plan("Un día", day(700)), options, week])).toEqual({ meal: 900, day: 2500 });
    expect(planScales([plan("Texto", day(null))])).toEqual({ meal: 1, day: 1 });
  });

  it("agrupa en el orden de los estantes, de menos a más kcal; sin kcal al final y los empates por nombre", () => {
    const groups = groupPlans([
      plan("Nueva", []), plan("Texto", day(null)), plan("Zeta", day(1500)), plan("Ágil", day(1500)), plan("Alta", day(2500)),
      plan("Opciones", [meal("Cena", [item(1)], { isOptions: true })]),
    ]);
    expect(groups.map((g) => [g.kind, g.title, g.plans.map((p) => p.title)])).toEqual([
      ["DAY", "Un día", ["Ágil", "Zeta", "Alta", "Texto"]],
      ["OPTIONS", "Para elegir", ["Opciones"]],
      ["UNFINISHED", "Para terminar", ["Nueva"]],
    ]);
  });

  it("busca por nombre, notas, comida o alimento, sin tildes ni mayúsculas y con todas las palabras", () => {
    const plans = [
      { id: "a", searchText: planSearchText({ title: "Sin TACC", notes: "Celiaquía", meals: ["Merienda", "Cena"], foods: ["Puré de zapallo"] }) },
      { id: "b", searchText: planSearchText({ title: "Vegetariana", notes: null, meals: ["Desayuno"], foods: ["Lentejas", "Té con leche"] }) },
    ];
    const ids = (query: string) => filterPlans(plans, query).map((p) => p.id);
    expect(ids("tacc")).toEqual(["a"]);
    expect(ids("CELIAQUIA")).toEqual(["a"]);
    expect(ids("pure zapallo")).toEqual(["a"]);
    expect(ids("té")).toEqual(["b"]);
    expect(ids("cena")).toEqual(["a"]);
    expect(ids("lentejas zapallo")).toEqual([]);
    expect(ids("  ")).toEqual(["a", "b"]);
  });
});
