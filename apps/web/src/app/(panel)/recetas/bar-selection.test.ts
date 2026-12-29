import { describe, expect, it } from "vitest";
import { barAt, shareText, stepBar } from "./bar-selection";

describe("barAt", () => {
  it("reparte el ancho entre las tres, sin huecos: en la separación siempre hay una", () => {
    expect([0, 119, 121, 239, 241, 360].map((x) => barAt(x, 360))).toEqual(["protein", "protein", "carbs", "carbs", "fat", "fat"]);
    for (let x = 0; x <= 360; x++) expect(barAt(x, 360)).toBeTruthy();
  });
  it("pasado el borde queda la última, y sin ancho no hay ninguna", () => {
    expect([barAt(-20, 360), barAt(500, 360)]).toEqual(["protein", "fat"]);
    expect(barAt(10, 0)).toBeNull();
  });
});

describe("stepBar", () => {
  it("las flechas pasan de una a otra y se detienen en las puntas", () => {
    expect(stepBar("protein", "ArrowRight")).toBe("carbs");
    expect(stepBar("carbs", "ArrowLeft")).toBe("protein");
    expect(stepBar("protein", "ArrowLeft")).toBe("protein");
    expect(stepBar("fat", "ArrowUp")).toBe("fat");
    expect([stepBar("fat", "Home"), stepBar("protein", "End")]).toEqual(["protein", "fat"]);
  });
  it("sin ninguna elegida empieza por la primera; otra tecla no hace nada", () => {
    expect(stepBar(null, "ArrowRight")).toBe("protein");
    expect(stepBar("carbs", "Enter")).toBeNull();
  });
});

it("shareText dice lo mismo que se ve al recorrerlas", () => {
  expect(shareText("protein", 38, 43.6)).toBe("Proteínas: 38 g, 44 % de la energía");
  expect(shareText("carbs", 25.64, 29.4)).toBe("Carbohidratos: 25,6 g, 29 % de la energía");
});
