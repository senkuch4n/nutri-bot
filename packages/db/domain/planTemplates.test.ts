// HU-018c-2 (pendiente de la revisión de 018c-1): applyTemplateToPatient copia los ítems de receta
// con su receta, sus porciones y su día (prisma mockeado, patrón de weeklyMenu.test.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ prisma: {} as Record<string, any> }));
vi.mock("../index", () => ({ prisma: mocks.prisma }));

import {
  TemplateNotPublishedError, applyTemplateToPatient, listTemplates, listTemplatesWithMeals, getTemplate, createTemplate,
  updateTemplate, deleteTemplate, addTemplateMeal, deleteTemplateMeal, getTemplateMeal,
  addTemplateMealItem, deleteTemplateMealItem,
} from "./planTemplates";
import { markTemplateReviewed } from "./planTemplateImport";
import { nextItemOrder } from "./weeklyMenu";

const p = () => mocks.prisma;
const dec = (v: number) => ({ toString: () => String(v) });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.prisma.planTemplate = { findUnique: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), updateMany: vi.fn() };
  mocks.prisma.templateMeal = { createMany: vi.fn(), create: vi.fn(), count: vi.fn(), findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() };
  mocks.prisma.templateMealItem = { create: vi.fn(), delete: vi.fn(), findFirst: vi.fn() };
  mocks.prisma.nutritionPlan = { create: vi.fn(), findUnique: vi.fn() };
  mocks.prisma.food = { findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => [
    { id: "official", source: "SARA2", tenantId: null, active: false, catalogPresent: false },
    { id: "own", source: "PROPIO", tenantId: "tenantA" },
    { id: "foreign", source: "PROPIO", tenantId: "tenantB" },
    { id: "unowned", source: "PROPIO", tenantId: null },
  ].filter(({ id }) => where.id.in.includes(id))) };
  mocks.prisma.$transaction = vi.fn((fn: (tx: unknown) => unknown) => fn(mocks.prisma));
});

const template = {
  id: "tpl1",
  title: "Plantilla",
  notes: null,
  status: "PUBLISHED",
  sections: [] as { title: string; body: string; order: number }[],
  meals: [
    {
      id: "m1",
      name: "Desayuno",
      order: 0,
      mode: "PER_DAY",
      isOptions: false,
      items: [
        { foodId: null, customLabel: null, quantityGrams: null, notes: null, order: 0, weekday: "THU", recipeId: "r1", portions: dec(2) },
        { foodId: "f1", customLabel: null, quantityGrams: dec(250), notes: "sin azúcar", order: 1, weekday: "THU", recipeId: null, portions: null, measureQty: null, measureName: null, measurePlural: null, measureGrams: null },
        { foodId: "f2", customLabel: null, quantityGrams: dec(10), notes: null, order: 2, weekday: "THU", recipeId: null, portions: null, measureQty: dec(1), measureName: "cda", measurePlural: "cdas", measureGrams: dec(10) },
      ],
    },
  ],
};

describe("direct template ownership", () => {
  const scope = { templateId: "tpl1", tenantId: "tenantA" };
  const root = { id: scope.templateId, tenantId: scope.tenantId };
  const relation = { templateId: scope.templateId, template: { tenantId: scope.tenantId } };

  it("limits list and detail to the owner", async () => {
    p().planTemplate.findMany.mockImplementation(({ where }: { where?: { tenantId?: string } }) =>
      [template, { ...template, id: "tpl2", tenantId: "tenantB" }].filter((t) =>
        !where?.tenantId || where.tenantId === ("tenantId" in t ? t.tenantId : "tenantA")));
    p().planTemplate.findUnique.mockImplementation(({ where }: { where: { id: string; tenantId?: string } }) =>
      where.id === "tpl2" && where.tenantId === "tenantA" ? null : template);
    expect(await listTemplates({ tenantId: "tenantA" })).toEqual([template]);
    expect(await getTemplate("tpl2", "tenantA")).toBeNull();
    expect(await getTemplate("tpl1", "tenantA")).toBe(template);
  });

  it("creates with ownership and defaults, and filters effective root writes", async () => {
    p().planTemplate.create.mockResolvedValue(template);
    await createTemplate({ title: "New" }, "tenantA");
    expect(p().planTemplate.create).toHaveBeenCalledWith({ data: { title: "New", tenantId: "tenantA" } });
    expect(p().templateMeal.createMany).toHaveBeenCalledOnce();
    await updateTemplate("tpl1", { title: "Edit" }, "tenantA");
    await deleteTemplate("tpl1", "tenantA");
    expect(p().planTemplate.update).toHaveBeenCalledWith({ where: root, data: { title: "Edit" } });
    expect(p().planTemplate.delete).toHaveBeenCalledWith({ where: root });
  });

  it.each(["update", "delete"] as const)("rejects a foreign template %s without changing its row", async (operation) => {
    let foreign: { id: string; tenantId: string; title: string } | undefined = {
      id: "tpl2", tenantId: "tenantB", title: "Foreign template",
    };
    const before = { ...foreign };
    const notFound = Object.assign(new Error("Record not found"), { code: "P2025" });
    p().planTemplate[operation].mockImplementation(async ({ where, data }: {
      where: { id: string; tenantId?: string }; data?: { title: string };
    }) => {
      if (!foreign || where.id !== foreign.id || (where.tenantId !== undefined && where.tenantId !== foreign.tenantId)) {
        throw notFound;
      }
      const updated = { ...foreign, ...data };
      foreign = operation === "delete" ? undefined : updated;
      return updated;
    });

    const result = operation === "delete"
      ? deleteTemplate("tpl2", scope.tenantId)
      : updateTemplate("tpl2", { title: "Unauthorized edit" }, scope.tenantId);
    await expect(result).rejects.toMatchObject({ code: "P2025" });
    expect(foreign).toEqual(before);
    expect(p().planTemplate[operation]).toHaveBeenCalledOnce();
    expect(p().planTemplate[operation]).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "tpl2", tenantId: scope.tenantId },
    }));
  });

  it("scopes meal creation, lookup and deletion to the template and tenant", async () => {
    p().templateMeal.count.mockResolvedValue(1);
    await addTemplateMeal("tpl1", { name: "Lunch", order: 2 }, "tenantA");
    expect(p().templateMeal.count).toHaveBeenCalledWith({ where: { ...relation, mode: "PER_DAY" } });
    expect(p().planTemplate.update).toHaveBeenCalledWith(expect.objectContaining({ where: root, data: {
      meals: { create: { name: "Lunch", order: 2, mode: "PER_DAY", isOptions: false } },
    } }));
    await getTemplateMeal("m1", scope);
    expect(p().templateMeal.findUnique).toHaveBeenCalledWith({ where: { id: "m1", ...relation }, select: { id: true } });
    await deleteTemplateMeal("m2", scope);
    expect(p().templateMeal.delete).toHaveBeenCalledWith({ where: { id: "m2", ...relation } });
    expect(p().templateMeal.create).not.toHaveBeenCalled();
  });

  it("rejects a mismatched meal before item creation, and filters both item writes", async () => {
    p().templateMeal.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({ mode: "PER_DAY" });
    const item = { order: 1, weekday: "TUE" as const, customLabel: "Food" };
    await expect(addTemplateMealItem("m2", item, scope)).rejects.toThrow("La comida no existe.");
    expect(p().templateMeal.update).not.toHaveBeenCalled();
    expect(p().templateMealItem.create).not.toHaveBeenCalled();
    await addTemplateMealItem("m1", item, scope);
    expect(p().templateMeal.findUnique).toHaveBeenLastCalledWith({ where: { id: "m1", ...relation }, select: { mode: true } });
    expect(p().templateMeal.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "m1", ...relation }, data: { items: { create: item } } }));
    await deleteTemplateMealItem("i2", scope);
    expect(p().templateMealItem.delete).toHaveBeenCalledWith({ where: { id: "i2", meal: relation } });
  });

  it.each(["foreign", "unowned", "missing"])("rejects a scoped %s food before changing the meal", async (foodId) => {
    p().templateMeal.findUnique.mockResolvedValue({ mode: "EVERY_DAY" });
    await expect(addTemplateMealItem("m1", { foodId, order: 1 }, scope)).rejects.toThrow("El alimento no está disponible para este consultorio.");
    expect(p().templateMeal.update).not.toHaveBeenCalled();
    expect(p().templateMealItem.create).not.toHaveBeenCalled();
  });

  it.each(["official", "own"])("accepts the scoped %s reference without altering it", async (foodId) => {
    p().templateMeal.findUnique.mockResolvedValue({ mode: "EVERY_DAY" });
    p().templateMeal.update.mockResolvedValue({ id: "m1" });
    await expect(addTemplateMealItem("m1", { foodId, order: 1 }, scope)).resolves.toEqual({ id: "m1" });
    expect(p().templateMeal.update).toHaveBeenCalledWith({ where: { id: "m1", ...relation }, data: {
      items: { create: { foodId, order: 1, weekday: null } },
    }, select: { id: true } });
  });

  it("HU-025: sin alcance (llamador JS que lo omite) no escribe nada", async () => {
    p().templateMeal.findUnique.mockResolvedValue({ mode: "EVERY_DAY" });
    const unscoped = addTemplateMealItem as unknown as (...args: unknown[]) => Promise<unknown>;
    await expect(unscoped("m1", { foodId: "unowned", order: 1 })).rejects.toThrow();
    expect(p().templateMealItem.create).not.toHaveBeenCalled();
    expect(p().templateMeal.update).not.toHaveBeenCalled();
  });

  it("scopes item order by meal, day, template and tenant", async () => {
    p().templateMealItem.findFirst.mockResolvedValue({ order: 4 });
    expect(await nextItemOrder("template", "m1", "TUE", scope)).toBe(5);
    expect(p().templateMealItem.findFirst).toHaveBeenCalledWith({
      where: { mealId: "m1", weekday: "TUE", meal: relation }, orderBy: { order: "desc" }, select: { order: true },
    });
  });

  it("limits review stamping to the first review of an imported draft in the current tenant", async () => {
    await markTemplateReviewed("tpl1", "tenantA");
    expect(p().planTemplate.updateMany).toHaveBeenCalledWith({
      where: { ...root, status: "DRAFT", origin: "IMPORT", reviewedAt: null },
      data: { reviewedAt: expect.any(Date) },
    });
  });
});

describe("markTemplateReviewed: la fecha de la última edición", () => {
  const OLD = new Date("2026-01-01T00:00:00Z");
  type Row = { id: string; tenantId: string; status: string; origin: string; reviewedAt: Date | null; updatedAt: Date };
  const row = (extra: Partial<Row> = {}): Row =>
    ({ id: "tpl1", tenantId: "tenantA", status: "PUBLISHED", origin: "MANUAL", reviewedAt: null, updatedAt: OLD, ...extra });

  /** updateMany sobre filas en memoria, con el @updatedAt de Prisma. */
  async function touch(before: Row, id = "tpl1", tenantId: string | undefined = "tenantA") {
    const rows = [{ ...before }];
    p().planTemplate.updateMany.mockImplementation(async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
      const hit = rows.filter((r) => Object.entries(where).every(([key, value]) => r[key as keyof Row] === value));
      for (const r of hit) Object.assign(r, { updatedAt: new Date() }, data);
      return { count: hit.length };
    });
    await markTemplateReviewed(id, tenantId);
    return rows[0]!;
  }

  it("una plantilla hecha a mano: cambia updatedAt y no se marca revisada", async () => {
    const after = await touch(row());
    expect(after.updatedAt.getTime()).toBeGreaterThan(OLD.getTime());
    expect(after).toEqual({ ...row(), updatedAt: after.updatedAt });
  });

  it("un borrador importado sin revisar: cambian las dos fechas y nada más", async () => {
    const draft = row({ status: "DRAFT", origin: "IMPORT" });
    const after = await touch(draft);
    expect(after.reviewedAt).toBeInstanceOf(Date);
    expect(after.updatedAt.getTime()).toBeGreaterThan(OLD.getTime());
    expect(after).toEqual({ ...draft, reviewedAt: after.reviewedAt, updatedAt: after.updatedAt });
  });

  it("un borrador ya revisado conserva la fecha de su revisión", async () => {
    const after = await touch(row({ status: "DRAFT", origin: "IMPORT", reviewedAt: OLD }));
    expect(after.reviewedAt).toBe(OLD);
    expect(after.updatedAt.getTime()).toBeGreaterThan(OLD.getTime());
  });

  it("una plantilla de otro consultorio o que no existe: no escribe nada", async () => {
    const foreign = row({ tenantId: "tenantB", status: "DRAFT", origin: "IMPORT" });
    expect(await touch(foreign)).toEqual(foreign);
    expect(await touch(row(), "missing")).toEqual(row());
  });
});


// HU-025b-1: applyTemplateToPatient ya no tiene camino sin tenant. Los casos de copia corren con el
// consultorio de la plantilla y de la paciente (los dos mockeados como propios).
const T_ID = "tenantA";
function scopedApply() {
  p().patient = { findUnique: vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id })) };
  p().recipe = { count: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => where.id.in.length) };
}
function withFoods<T extends { meals: { items: { foodId: string | null }[] }[] }>(t: T): T {
  return { ...t, meals: t.meals.map((m) => ({ ...m, items: m.items.map((i) => ({ ...i, food: i.foodId ? { source: "SARA2" } : null })) })) };
}

describe("applyTemplateToPatient", () => {
  beforeEach(scopedApply);
  it("copia el ítem de receta con recipeId, portions y weekday, y el de alimento sin porciones", async () => {
    p().planTemplate.findUnique.mockResolvedValue(withFoods(template));
    p().nutritionPlan.create.mockResolvedValue({ id: "plan1" });
    p().nutritionPlan.findUnique.mockResolvedValue({ id: "plan1" });

    await applyTemplateToPatient("tpl1", "pat1", T_ID);

    expect(p().nutritionPlan.create).toHaveBeenCalledTimes(1);
    const data = p().nutritionPlan.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ patientId: "pat1", title: "Plantilla", status: "DRAFT" });
    const meal = data.meals.create[0];
    expect(meal).toMatchObject({ name: "Desayuno", mode: "PER_DAY", isOptions: false, order: 0 });
    const [recipeItem, foodItem] = meal.items.create;
    expect(recipeItem).toMatchObject({ recipeId: "r1", weekday: "THU", foodId: null, quantityGrams: null, customLabel: null, order: 0 });
    expect(Number(recipeItem.portions.toString())).toBe(2);
    expect(foodItem).toMatchObject({ foodId: "f1", recipeId: null, portions: null, weekday: "THU", notes: "sin azúcar" });
    expect(foodItem).toMatchObject({ measureQty: null, measureName: null, measurePlural: null, measureGrams: null });
  });

  it("HU-018d: copia la medida casera del ítem (cantidad, nombre, plural y gramos por medida)", async () => {
    p().planTemplate.findUnique.mockResolvedValue(withFoods(template));
    p().nutritionPlan.create.mockResolvedValue({ id: "plan1" });
    p().nutritionPlan.findUnique.mockResolvedValue({ id: "plan1" });

    await applyTemplateToPatient("tpl1", "pat1", T_ID);

    const measureItem = p().nutritionPlan.create.mock.calls[0][0].data.meals.create[0].items.create[2];
    expect(measureItem).toMatchObject({ foodId: "f2", measureName: "cda", measurePlural: "cdas", order: 2, weekday: "THU" });
    expect(Number(measureItem.measureQty.toString())).toBe(1);
    expect(Number(measureItem.measureGrams.toString())).toBe(10);
    expect(Number(measureItem.quantityGrams.toString())).toBe(10);
  });

  it("si la plantilla no existe, no crea nada", async () => {
    p().planTemplate.findUnique.mockResolvedValue(null);
    await expect(applyTemplateToPatient("nope", "pat1", T_ID)).rejects.toThrow(/Plantilla no encontrada/);
    expect(p().nutritionPlan.create).not.toHaveBeenCalled();
  });
});

// HU-020: listar por estado, rechazar borradores y copiar los textos del plan.
describe("tenant-scoped template application", () => {
  const tenantId = "tenantA";
  const plan = { id: "plan1", tenantId };

  beforeEach(() => {
    p().patient = { findUnique: vi.fn(({ where }) => where.id === "pat2" && where.tenantId === tenantId ? null : { id: where.id }) };
    p().recipe = { count: vi.fn(({ where }) => where.tenantId === tenantId && !where.id.in.includes("foreignRecipe") ? where.id.in.length : 0) };
    p().planTemplate.findUnique.mockImplementation(({ where }: { where: { id: string; tenantId?: string } }) =>
      where.id === "tpl2" && where.tenantId === tenantId ? null : template);
    p().nutritionPlan.create.mockResolvedValue(plan);
    p().nutritionPlan.findUnique.mockResolvedValue(plan);
  });

  it.each([["tpl2", "pat1"], ["tpl1", "pat2"]])("rejects a foreign source or destination (%s, %s) without a write", async (source, destination) => {
    await expect(applyTemplateToPatient(source!, destination!, tenantId)).rejects.toThrow();
    expect(p().nutritionPlan.create).not.toHaveBeenCalled();
    expect(p().nutritionPlan.findUnique).not.toHaveBeenCalled();
  });

  it.each(["foreignRecipe", "historicalFood"])("rejects an unsafe %s reference before writing", async (reference) => {
    p().planTemplate.findUnique.mockResolvedValue({ ...template, meals: [{ ...template.meals[0], items: [reference === "foreignRecipe"
      ? { ...template.meals[0]!.items[0], recipeId: reference }
      : { ...template.meals[0]!.items[1], food: { source: "PROPIO" } }] }] });
    await expect(applyTemplateToPatient("tpl1", "pat1", tenantId)).rejects.toThrow();
    expect(p().nutritionPlan.create).not.toHaveBeenCalled();
    expect(p().nutritionPlan.findUnique).not.toHaveBeenCalled();
  });

  it("rejects a stored food ID with no matching food before copying", async () => {
    p().planTemplate.findUnique.mockResolvedValue({ ...template, meals: [{ ...template.meals[0], items: [
      { ...template.meals[0]!.items[1], food: null },
    ] }] });
    await expect(applyTemplateToPatient("tpl1", "pat1", tenantId)).rejects.toMatchObject({ name: "TemplateApplicationUnavailableError", message: "Plantilla no encontrada" });
    expect(p().nutritionPlan.create).not.toHaveBeenCalled();
  });

  it("copies valid content into a plan owned by the destination tenant", async () => {
    const sections = [{ title: "Texto", body: "Contenido", order: 3 }];
    p().planTemplate.findUnique.mockResolvedValue({ ...template, sections, meals: template.meals.map((meal) => ({
      ...meal, items: meal.items.map((item) => ({ ...item, food: item.foodId ? { source: "SARA2" } : null })),
    })) });
    expect(await applyTemplateToPatient("tpl1", "pat1", tenantId)).toEqual(plan);
    expect(p().patient.findUnique).toHaveBeenCalledWith({ where: { id: "pat1", tenantId }, select: { id: true } });
    expect(p().planTemplate.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "tpl1", tenantId } }));
    expect(p().recipe.count).toHaveBeenCalledWith({ where: { id: { in: ["r1"] }, tenantId } });
    expect(p().nutritionPlan.create).toHaveBeenCalledWith({ data: expect.objectContaining({
      patientId: "pat1", tenantId, title: "Plantilla", notes: null, status: "DRAFT", sections: { create: sections },
      meals: { create: [expect.objectContaining({ mode: "PER_DAY", isOptions: false, items: { create: [
        expect.objectContaining({ recipeId: "r1", portions: expect.any(Object), weekday: "THU" }),
        expect.objectContaining({ foodId: "f1", notes: "sin azúcar" }),
        expect.objectContaining({ foodId: "f2", measureName: "cda", measurePlural: "cdas" }),
      ] } })] },
    }), select: { id: true } });
    expect(p().nutritionPlan.findUnique).not.toHaveBeenCalled();
  });
});

describe("HU-020 listTemplates", () => {
  const select = { id: true, title: true, notes: true, status: true, origin: true, reviewedAt: true };

  it("sin filtro: borradores primero y los 6 campos", async () => {
    p().planTemplate.findMany.mockResolvedValue([]);
    await listTemplates();
    const args = p().planTemplate.findMany.mock.calls[0][0];
    expect(args.where).toBeUndefined();
    expect(args.orderBy).toEqual([{ status: "asc" }, { title: "asc" }]);
    expect(args.select).toEqual(select);
  });

  it("con status: filtra", async () => {
    p().planTemplate.findMany.mockResolvedValue([]);
    await listTemplates({ status: "PUBLISHED" });
    expect(p().planTemplate.findMany.mock.calls[0][0].where).toEqual({ status: "PUBLISHED" });
  });
});

describe("listTemplatesWithMeals", () => {
  it("una sola consulta, solo del consultorio, con la fecha de edición y las comidas en orden", async () => {
    const rows = [template];
    p().planTemplate.findMany.mockResolvedValue(rows);
    expect(await listTemplatesWithMeals("tenantA")).toBe(rows);
    expect(p().planTemplate.findMany).toHaveBeenCalledOnce();
    const args = p().planTemplate.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ tenantId: "tenantA" });
    expect(args.select).toMatchObject({ id: true, title: true, notes: true, status: true, origin: true, reviewedAt: true, updatedAt: true });
    expect(args.select.meals.orderBy).toEqual({ order: "asc" });
    expect(args.select.meals.select).toMatchObject({ id: true, name: true, mode: true, isOptions: true });
    expect(args.select.meals.select.items.orderBy).toEqual({ order: "asc" });
    const items = args.select.meals.select.items.select;
    expect(items).toMatchObject({ customLabel: true, quantityGrams: true, weekday: true, portions: true });
    expect(items.food.select).toMatchObject({ name: true, kcalPer100: true });
    expect(items.recipe.select).toMatchObject({ name: true, yieldPortions: true });
    // Lo que se lee en Plantillas: medidas caseras, textos y cuántos avisos del importador quedan.
    expect(items).toMatchObject({ notes: true, measureQty: true, measureName: true, measurePlural: true, measureGrams: true });
    expect(args.select.sections).toEqual({ orderBy: { order: "asc" }, select: { id: true, title: true, body: true } });
    expect(args.select.importHints).toBe(true);
    // La lista no necesita los micronutrientes: son un JSON por alimento.
    expect(JSON.stringify(items)).not.toContain("nutrients");
  });
});

describe("HU-020 applyTemplateToPatient", () => {
  beforeEach(scopedApply);
  it("un borrador → TemplateNotPublishedError, sin crear el plan", async () => {
    p().planTemplate.findUnique.mockResolvedValue(withFoods({ ...template, status: "DRAFT" }));
    await expect(applyTemplateToPatient("tpl1", "pat1", T_ID)).rejects.toBeInstanceOf(TemplateNotPublishedError);
    expect(p().nutritionPlan.create).not.toHaveBeenCalled();
  });

  it("copia las secciones en el orden de la plantilla", async () => {
    p().planTemplate.findUnique.mockResolvedValue(withFoods({
      ...template,
      sections: [
        { id: "s1", title: "Recomendaciones", body: "a\nb", order: 0 },
        { id: "s2", title: "Reemplazos", body: "c", order: 1 },
      ],
    }));
    p().nutritionPlan.create.mockResolvedValue({ id: "plan1" });
    p().nutritionPlan.findUnique.mockResolvedValue({ id: "plan1" });
    await applyTemplateToPatient("tpl1", "pat1", T_ID);
    expect(p().nutritionPlan.create.mock.calls[0][0].data.sections).toEqual({
      create: [
        { title: "Recomendaciones", body: "a\nb", order: 0 },
        { title: "Reemplazos", body: "c", order: 1 },
      ],
    });
  });

  it("sin secciones → create: []", async () => {
    p().planTemplate.findUnique.mockResolvedValue(withFoods(template));
    p().nutritionPlan.create.mockResolvedValue({ id: "plan1" });
    p().nutritionPlan.findUnique.mockResolvedValue({ id: "plan1" });
    await applyTemplateToPatient("tpl1", "pat1", T_ID);
    expect(p().nutritionPlan.create.mock.calls[0][0].data.sections).toEqual({ create: [] });
  });
});
