import { validateRecipeForPublish } from "@nutri-bot/core";
import { describe, expect, it, vi } from "vitest";

vi.mock("../index", () => ({ prisma: {} }));
vi.mock("../domain/legacySchedulingScope", () => ({ resolveLegacySchedulingScope: async () => ({ scope: { tenantId: "t1" } }) }));

import { RECIPES, seedRecetas } from "./seed-recetas";

function db({ used = 0, foods = (keys: string[]) => keys } = {}) {
  const tx = {
    planMealItem: { count: vi.fn().mockResolvedValue(used) },
    templateMealItem: { count: vi.fn().mockResolvedValue(0) },
    food: {
      findMany: vi.fn(async (q: { where: { sourceKey: { in: string[] } } }) =>
        foods(q.where.sourceKey.in).map((sourceKey) => ({ id: `id:${sourceKey}`, sourceKey })),
      ),
    },
    recipe: { create: vi.fn(), deleteMany: vi.fn().mockResolvedValue({ count: 3 }) },
  };
  return { tx, client: { $transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } as never };
}

describe("seed-recetas", () => {
  it("las que no son borrador cumplen lo mismo que se pide para publicar", () => {
    for (const r of RECIPES.filter((r) => r.status !== "DRAFT")) {
      const issues = validateRecipeForPublish({
        name: r.name, type: r.type, moments: r.moments, yieldPortions: r.yields, portionHousehold: r.portion, origin: "MANUAL", sourceName: null,
        ingredients: r.ingredients.map(([foodId, label, grams]) => ({ foodId, label, grams, noQuantity: grams === null })),
      });
      expect(issues, r.name).toEqual([]);
    }
  });

  it("crea cada receta con id propio, en el consultorio y con sus alimentos", async () => {
    const { tx, client } = db();
    await seedRecetas(client);
    const rows = tx.recipe.create.mock.calls.map(([q]) => q.data);
    expect(rows).toHaveLength(RECIPES.length);
    for (const r of rows) {
      expect(r.id.startsWith("demo-recetas-")).toBe(true);
      expect(r.tenantId).toBe("t1");
    }
    expect(rows[0].ingredients.create[0].foodId).toBe("id:sara2:t03:harina-de-trigo-integral-cruda");
  });

  it("al borrar toca solo las filas propias", async () => {
    const { tx, client } = db();
    expect(await seedRecetas(client, { remove: true })).toBe(3);
    expect(tx.recipe.deleteMany).toHaveBeenCalledWith({ where: { id: { startsWith: "demo-recetas-" } } });
    expect(tx.recipe.create).not.toHaveBeenCalled();
  });

  it("si una receta de demo está en un plan no toca nada", async () => {
    const { tx, client } = db({ used: 1 });
    await expect(seedRecetas(client)).rejects.toThrow("no se tocó nada");
    expect(tx.recipe.deleteMany).not.toHaveBeenCalled();
  });

  it("sin la base SARA 2 avisa y no crea nada", async () => {
    const { tx, client } = db({ foods: () => [] });
    await expect(seedRecetas(client)).rejects.toThrow("SARA 2");
    expect(tx.recipe.create).not.toHaveBeenCalled();
  });
});
