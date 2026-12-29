// El modal de agregar (HTML estático, sin DOM): qué se ofrece antes de escribir.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(panel)/recipe-picker-actions", () => ({}));
vi.mock("@/app/(panel)/food-measure-actions", () => ({}));

import { FoodCatalogProvider, type FoodOption } from "@/components/food-catalog";
import { AddItem } from "./add-item";
import { MenuOwnerContext, type MenuOwner } from "./menu-owner";

const food = (id: string, name: string, kcalPer100: number): FoodOption => ({ id, name, group: "FRUTAS", source: "SARA2", kcalPer100 });
const owner = { kind: "plan", id: "pl", field: "planId", addItem: async () => {} } as unknown as MenuOwner;

const html = (usedIds: string[], inMeal: string[] = []) =>
  renderToStaticMarkup(
    <MenuOwnerContext.Provider value={owner}>
      <FoodCatalogProvider foods={[food("d", "Damasco, fresco", 46), food("k", "Kiwi", 56), food("p", "Pera", 57)]} usedIds={usedIds}>
        <AddItem mealId="m" weekday="" where="Desayuno" kcal={0} inMeal={inMeal} session={{ id: 1, isOpen: true }} hidden={false} onShow={() => {}} />
      </FoodCatalogProvider>
    </MenuOwnerContext.Provider>,
  );
const options = (markup: string) => markup.match(/role="option"/g)?.length ?? 0;

describe("AddItem", () => {
  it("antes de escribir ofrece lo de las otras comidas, una vez cada uno, en orden y sin lo que esta ya tiene", () => {
    const markup = html(["k", "d", "k", "p", "ya-no-existe"], ["p"]);
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Del plan</);
    expect(options(markup)).toBe(2);
    expect(markup.indexOf("Kiwi")).toBeLessThan(markup.indexOf("Damasco"));
    expect(markup).not.toContain("Pera");
  });

  it("si no hay nada de otras comidas abre el primer estante, por grupos, y sin elegir no hay nada para mandar", () => {
    const markup = html(["p"], ["p"]);
    expect(markup).not.toContain("Del plan");
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Frescos</);
    expect(markup).toContain('role="group" aria-label="Frutas"');
    expect(options(markup)).toBe(3);
    expect(markup).not.toContain('aria-selected="true"');
    expect(markup).not.toContain('name="foodId"');
    expect(markup).not.toContain('type="submit"');
  });
});
