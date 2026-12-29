import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ get: vi.fn(), foods: vi.fn(), usage: vi.fn(), measures: vi.fn(), forTenant: vi.fn() }));
const context = vi.hoisted(() => vi.fn());
vi.mock("@nutri-bot/db/domain", () => ({
  recipesForTenant: db.forTenant,
  listMeasuresForPicker: db.measures,
}));
vi.mock("@/lib/tenant-context", () => ({ requireTenantContext: context }));

import { loadRecipeAction } from "./edit-actions";

const recipe = { id: "r1", status: "PUBLISHED", ingredients: [{ food: { id: "f1" } }, { food: null }] };

beforeEach(() => {
  vi.clearAllMocks();
  context.mockResolvedValue({ tenantId: "t1" });
  db.forTenant.mockReturnValue({ get: db.get, foods: db.foods, usage: db.usage });
  db.get.mockResolvedValue(recipe);
  db.foods.mockResolvedValue([{ id: "f1" }]);
  db.measures.mockResolvedValue({ f1: [] });
  db.usage.mockResolvedValue({ plans: 2, templates: 0 });
});

describe("loadRecipeAction", () => {
  it("trae la receta del consultorio con sus alimentos, aunque ya no se ofrezcan, y dónde se usa", async () => {
    expect(await loadRecipeAction("r1")).toEqual({ recipe, foods: [{ id: "f1" }], measures: { f1: [] }, usage: { plans: 2, templates: 0 } });
    expect(db.forTenant).toHaveBeenCalledWith("t1");
    expect(db.foods).toHaveBeenCalledWith(["f1"]);
  });

  it("sin sesión no lee nada", async () => {
    context.mockRejectedValue(new Error("no_context"));
    expect(await loadRecipeAction("r1")).toBeNull();
    expect(db.forTenant).not.toHaveBeenCalled();
  });

  it("no abre una receta ajena ni un borrador, que se revisa aparte", async () => {
    db.get.mockResolvedValueOnce(null).mockResolvedValueOnce({ ...recipe, status: "DRAFT" });
    expect(await loadRecipeAction("x")).toBeNull();
    expect(await loadRecipeAction("r1")).toBeNull();
    expect(db.foods).not.toHaveBeenCalled();
  });

  it("si la base falla, avisa con null y sin filtrar datos al log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.usage.mockRejectedValue(new Error("secreto"));
    expect(await loadRecipeAction("r1")).toBeNull();
    expect(JSON.stringify(log.mock.calls)).not.toContain("secreto");
    log.mockRestore();
  });
});
