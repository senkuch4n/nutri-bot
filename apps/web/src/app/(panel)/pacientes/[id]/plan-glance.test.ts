import { describe, expect, it } from "vitest";
import type { Weekday } from "@nutri-bot/core";
import type { TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { mainPlan, planGlance } from "./plan-glance";

const item = (id: string, foodName: string, kcal: number | null, weekday: Weekday | null = null): TemplateMeal["items"][number] => ({
  id, foodId: id, foodName, customLabel: null, quantityGrams: "100", notes: null, kcalBreakdown: null, weekday,
  macros: kcal === null ? null : { kcal, protein: 10, carbs: 20, fat: 5, fiber: 1 },
});
const meal = (id: string, name: string, items: TemplateMeal["items"], mode: TemplateMeal["mode"] = "EVERY_DAY"): TemplateMeal => ({ id, name, mode, isOptions: false, items });
const plan = { id: "p", title: "Baja en sodio" };

describe("planGlance", () => {
  it("un día: el total y cada comida con sus kcal y sus alimentos, con el nombre corto", () => {
    const glance = planGlance(plan, [
      meal("d", "Desayuno", [item("l", "Leche descremada, sin fortificación", 88), item("k", "Kiwi", 45)]),
      meal("c", "Cena", []),
    ]);
    expect(glance).toMatchObject({ kcal: 133, unit: "kcal por día", macros: { protein: 20, carbs: 40, fat: 10 } });
    expect(glance.columns).toEqual([
      { key: "d", label: "Desayuno", kcal: "133 kcal", foods: ["Leche descremada", "Kiwi"] },
      { key: "c", label: "Cena", kcal: null, foods: [] },
    ]);
  });

  it("una semana: los siete días, y el promedio de los cargados", () => {
    const glance = planGlance(plan, [meal("a", "Almuerzo", [item("s", "Sopa", 300, "MON"), item("p", "Pollo", 500, "WED")], "PER_DAY")]);
    expect(glance.kcal).toBe(400);
    expect(glance.columns.map(({ label, kcal }) => [label, kcal])).toEqual([
      ["Lunes", "300 kcal"], ["Martes", null], ["Miércoles", "500 kcal"], ["Jueves", null], ["Viernes", null], ["Sábado", null], ["Domingo", null],
    ]);
  });

  it("sin alimentos no inventa un cero", () => {
    expect(planGlance(plan, [meal("d", "Desayuno", [])])).toMatchObject({ kcal: null, macros: null });
  });
});

describe("mainPlan", () => {
  const at = (id: string, status: "DRAFT" | "ACTIVE" | "ARCHIVED", day: number) => ({ id, status, updatedAt: new Date(Date.UTC(2026, 11, day)) });
  it("el activo más reciente, aunque haya un borrador más nuevo", () => {
    expect(mainPlan([at("b", "DRAFT", 20), at("a1", "ACTIVE", 1), at("a2", "ACTIVE", 5)])?.id).toBe("a2");
  });
  it("sin activo, el último borrador; solo archivados, ninguno", () => {
    expect(mainPlan([at("x", "ARCHIVED", 9), at("b1", "DRAFT", 2), at("b2", "DRAFT", 3)])?.id).toBe("b2");
    expect(mainPlan([at("x", "ARCHIVED", 9)])).toBeNull();
  });
});
