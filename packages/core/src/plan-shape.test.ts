import { describe, expect, it } from "vitest";
import type { Macros } from "./nutrition";
import { computeWeeklyTotals, type Weekday } from "./weekly-menu";
import {
  describePlanShape, filterPlans, formatPlanKcal, groupPlans, lastEditedPlan, planEditedText, planFigure, planKcalUnit, planScale,
  planSearchText, planShape, type PlanShapeItem, type PlanShapeMeal, type PlanShapeSource,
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
    expect(planFigure(shape([meal("Cena", [item(400), item(null)])]), null)).toEqual({ kcal: 400, text: "kcal por día", partial: true });
    expect(planFigure(week, null)).toEqual({ kcal: week.kcal, text: "kcal por día en promedio", partial: false });
    expect(planFigure(shape([]), null)).toEqual({ kcal: null, text: "Sin comidas", partial: false });
  });

  it("un día de la semana: lo de ese día, y el promedio al lado", () => {
    expect(planFigure(week, "WED")).toEqual({ kcal: 1000.4, text: "kcal el miércoles, 900 en promedio", partial: false });
    expect(planFigure(week, "TUE")).toEqual({ kcal: null, text: "Sin cargar el martes. 900 kcal por día en promedio", partial: false });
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

  it("la escala es la del día con más kcal, también el de una semana", () => {
    const week = plan("Semana", [meal("Cena", [item(500, "MON"), item(2500, "TUE")], { mode: "PER_DAY" })]);
    expect(planScale([plan("Un día", day(2000)), week])).toBe(2500);
    expect(planScale([plan("Texto", day(null))])).toBe(1);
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

  it("la última editada es una terminada; si no hay ninguna, la última de todas", () => {
    const draft = plan("Borrador", day(1), { day: 9, status: "DRAFT" });
    const empty = plan("Vacía", [], { day: 8 });
    expect(lastEditedPlan([draft, plan("Vieja", day(1), { day: 2 }), plan("Reciente", day(1), { day: 5 }), empty])?.title).toBe("Reciente");
    expect(lastEditedPlan([empty, draft])?.title).toBe("Borrador");
    expect(lastEditedPlan([])).toBeUndefined();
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
