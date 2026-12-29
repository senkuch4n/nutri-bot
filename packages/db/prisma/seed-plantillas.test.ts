import { WEEKDAYS, measureItemGrams, normalizeMeasureQty, parseTemplateHints, unplacedCount, validatePlanSectionInput } from "@nutri-bot/core";
import { describe, expect, it, vi } from "vitest";

vi.mock("../index", () => ({ prisma: {} }));
vi.mock("../domain/legacySchedulingScope", () => ({ resolveLegacySchedulingScope: async () => ({ scope: { tenantId: "t1" } }) }));

import { FOOD_KEYS, buildRows, removePlantillas, seedPlantillas } from "./seed-plantillas";

const NOW = new Date("2026-01-31T12:00:00Z");
const rows = buildRows("t1", new Map(FOOD_KEYS.map((key) => [key, `id:${key}`])), NOW);
const template = (title: string) => rows.templates.find((t) => t.title === title)!;
const mealsOf = (title: string) => rows.meals.filter((m) => m.templateId === template(title).id);
const itemsOf = (title: string) => mealsOf(title).flatMap((m) => rows.items.filter((i) => i.mealId === m.id));

/** `taken`: filas con ids propios ya en la base. `foreign`: filas ajenas colgadas de una plantilla de demo. */
function db({ taken = 0, foreign = 0, foods = (keys: string[]) => keys } = {}) {
  const table = () => ({
    count: vi.fn(async (q: { where: { id: { in?: string[] } } }) => (q.where.id.in ? taken : foreign)),
    createMany: vi.fn(),
    deleteMany: vi.fn().mockResolvedValue({ count: 11 }),
  });
  const tx = {
    planTemplate: table(),
    templateMeal: table(),
    templateMealItem: table(),
    planTemplateSection: table(),
    food: {
      findMany: vi.fn(async (q: { where: { sourceKey: { in: string[] } } }) =>
        foods(q.where.sourceKey.in).map((sourceKey) => ({
          id: `id:${sourceKey}`, sourceKey, kcalPer100: 100, proteinPer100: 10, carbsPer100: 10, fatPer100: 2, fiberPer100: null,
        })),
      ),
    },
  };
  const own = [tx.planTemplate, tx.templateMeal, tx.templateMealItem, tx.planTemplateSection];
  return { tx, own, client: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never };
}

describe("seed-plantillas: contenido", () => {
  it("trae las 11 plantillas con su estado y origen", () => {
    expect(rows.templates.map((t) => [t.title, t.status, t.origin])).toEqual([
      ["Descenso gradual", "PUBLISHED", "MANUAL"],
      ["Vegetariana, semana completa", "PUBLISHED", "MANUAL"],
      ["Baja en sodio", "PUBLISHED", "MANUAL"],
      ["Diabetes tipo 2, hidratos repartidos", "PUBLISHED", "MANUAL"],
      ["Ganancia de masa muscular", "PUBLISHED", "MANUAL"],
      ["Sin TACC, semana completa", "PUBLISHED", "MANUAL"],
      ["Desayunos y meriendas para elegir", "PUBLISHED", "MANUAL"],
      ["Día de competencia", "PUBLISHED", "MANUAL"],
      ["Plan de descenso Dra. anterior", "DRAFT", "IMPORT"],
      ["Hipercolesterolemia", "PUBLISHED", "IMPORT"],
      ["Plan nuevo", "PUBLISHED", "MANUAL"],
    ]);
    expect(rows.templates.every((t) => t.tenantId === "t1")).toBe(true);
    expect(mealsOf("Plan nuevo")).toEqual([]);
    expect(mealsOf("Diabetes tipo 2, hidratos repartidos")).toHaveLength(6);
    expect(mealsOf("Desayunos y meriendas para elegir").every((m) => m.isOptions)).toBe(true);
    expect(rows.sections.some((s) => s.templateId === template("Baja en sodio").id)).toBe(true);
  });

  it("todos los ids son propios y no se repiten", () => {
    const ids = [rows.templates, rows.meals, rows.items, rows.sections].flatMap((list) => list.map((r) => r.id));
    expect(ids.every((id) => id.startsWith("demo-plantillas-"))).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cumple las invariantes del menú semanal", () => {
    for (const meal of rows.meals) {
      const items = rows.items.filter((i) => i.mealId === meal.id);
      expect(items.length, meal.id).toBeGreaterThan(0);
      if (meal.mode === "PER_DAY") expect(meal.isOptions, meal.id).toBe(false);
      expect(items.every((i) => (i.weekday === null) === (meal.mode === "EVERY_DAY")), meal.id).toBe(true);
      for (const day of [null, ...WEEKDAYS]) {
        const orders = items.filter((i) => i.weekday === day).map((i) => i.order);
        expect(orders, meal.id).toEqual(orders.map((_, i) => i));
      }
    }
    for (const title of ["Vegetariana, semana completa", "Sin TACC, semana completa"]) {
      for (const name of ["Almuerzo", "Cena"]) {
        const meal = mealsOf(title).find((m) => m.name === name)!;
        expect(new Set(rows.items.filter((i) => i.mealId === meal.id).map((i) => i.weekday)).size, `${title} ${name}`).toBe(7);
      }
    }
  });

  it("cada ítem es un alimento con gramos o un texto, y la medida casera va completa", () => {
    for (const i of rows.items) {
      expect(i, i.id).not.toHaveProperty("recipeId");
      expect(i.foodId !== null, i.id).toBe(i.quantityGrams !== null);
      expect(i.foodId !== null, i.id).toBe(i.customLabel === null);
      const measure = [i.measureQty, i.measureName, i.measurePlural, i.measureGrams];
      if (measure.every((v) => v === null)) continue;
      expect(measure, i.id).not.toContain(null);
      expect(normalizeMeasureQty(i.measureQty!), i.id).toBe(i.measureQty);
      expect(i.quantityGrams, i.id).toBe(measureItemGrams(i.measureQty!, i.measureGrams!));
    }
  });

  it("los textos del plan son válidos", () => {
    for (const s of rows.sections) {
      expect(validatePlanSectionInput(s), s.id).toEqual({ ok: true, value: { title: s.title, body: s.body } });
    }
  });

  it("el borrador importado está sin revisar, solo con texto y con avisos legibles", () => {
    const draft = template("Plan de descenso Dra. anterior");
    const hints = parseTemplateHints(draft.importHints);
    expect(draft.reviewedAt).toBeNull();
    expect(draft.importKey).toMatch(/^pdf-sha256:[0-9a-f]{64}$/);
    expect(hints).toEqual(draft.importHints);
    expect(unplacedCount(hints)).toBeGreaterThan(0);
    expect(hints.length).toBeGreaterThan(unplacedCount(hints));
    expect(itemsOf(draft.title).every((i) => i.foodId === null)).toBe(true);

    const published = template("Hipercolesterolemia");
    expect(published.reviewedAt).toBeInstanceOf(Date);
    expect(published.importHints).toBeUndefined();
  });

  it("mezcla notas y fechas de edición", () => {
    expect(rows.templates.some((t) => t.notes === null)).toBe(true);
    expect(rows.templates.some((t) => t.notes !== null)).toBe(true);
    expect(new Set(rows.templates.map((t) => t.updatedAt.getTime())).size).toBe(rows.templates.length);
    expect(rows.templates.every((t) => t.createdAt <= t.updatedAt && t.updatedAt <= NOW)).toBe(true);
  });
});

describe("seed-plantillas: carga y borrado", () => {
  it("carga las filas y devuelve las kcal por día", async () => {
    const { tx, own, client } = db();
    const summary = await seedPlantillas(client, NOW);
    expect(tx.planTemplate.createMany).toHaveBeenCalledWith({ data: rows.templates });
    expect(tx.templateMeal.createMany).toHaveBeenCalledWith({ data: rows.meals });
    expect(tx.templateMealItem.createMany).toHaveBeenCalledWith({ data: rows.items });
    expect(tx.planTemplateSection.createMany).toHaveBeenCalledWith({ data: rows.sections });
    expect(own.every((t) => t.deleteMany.mock.calls.length === 0)).toBe(true);
    // Con 100 kcal cada 100 g, las kcal del día son los gramos.
    const grams = itemsOf("Descenso gradual").reduce((sum, i) => sum + i.quantityGrams!, 0);
    expect(summary[0]).toEqual({ id: template("Descenso gradual").id, title: "Descenso gradual", meals: 5, minKcal: grams, maxKcal: grams });
    expect(summary.at(-1)).toMatchObject({ title: "Plan nuevo", meals: 0, minKcal: 0, maxKcal: 0 });
  });

  it("si ya hay ids propios corta sin escribir", async () => {
    const { own, client } = db({ taken: 1 });
    await expect(seedPlantillas(client, NOW)).rejects.toThrow("no se tocó nada");
    for (const t of own) {
      expect(t.createMany).not.toHaveBeenCalled();
      expect(t.deleteMany).not.toHaveBeenCalled();
    }
  });

  it("sin la base SARA 2 avisa y no crea nada", async () => {
    const { own, client } = db({ foods: () => [] });
    await expect(seedPlantillas(client, NOW)).rejects.toThrow("SARA 2");
    for (const t of own) expect(t.createMany).not.toHaveBeenCalled();
  });

  it("al borrar usa solo los ids exactos de la seed", async () => {
    const { tx, own, client } = db();
    expect(await removePlantillas(client)).toBe(11);
    expect(tx.planTemplate.deleteMany).toHaveBeenCalledWith({ where: { id: { in: rows.templates.map((t) => t.id) } } });
    for (const t of own) expect(t.createMany).not.toHaveBeenCalled();
  });

  it("si agregaron algo a mano a una plantilla de demo no borra nada", async () => {
    const { own, client } = db({ foreign: 1 });
    await expect(removePlantillas(client)).rejects.toThrow("no se tocó nada");
    for (const t of own) expect(t.deleteMany).not.toHaveBeenCalled();
  });
});
