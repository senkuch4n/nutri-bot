import { describe, expect, it } from "vitest";
import { kcalText, nameParts, otherForms } from "./food-item";

const food = (id: string, name: string, group = "VERDURAS") => ({ id, name, group });

describe("nameParts", () => {
  it("separa el alimento de cómo viene, sin perder nada", () => {
    expect(nameParts("Pollo, pechuga sin piel, crudo")).toEqual({ head: "Pollo", rest: ", pechuga sin piel, crudo" });
    expect(nameParts("Ají en conserva")).toEqual({ head: "Ají en conserva", rest: "" });
  });
});

describe("otherForms", () => {
  it("son las del mismo alimento y grupo, sin él", () => {
    const raw = food("a", "Acelga, cruda");
    const foods = [raw, food("b", "Acelga, hervida"), food("c", "Acelga"), food("d", "Acelga, en tarta", "COMIDAS_RAPIDAS"), food("e", "Achicoria, cruda")];
    expect(otherForms(foods, raw).map(({ label }) => label)).toEqual(["hervida", "Acelga"]);
  });

  it("son cinco como mucho", () => {
    const foods = Array.from({ length: 9 }, (_, i) => food(String(i), `Queso, tipo ${i}`));
    expect(otherForms(foods, foods[0]!)).toHaveLength(5);
  });
});

describe("kcalText", () => {
  it("usa un decimal solo con valores chicos", () => {
    expect([0, 8.14, 9.96, 151.4, 1509].map(kcalText)).toEqual(["0", "8,1", "10", "151", "1.509"]);
  });
});
