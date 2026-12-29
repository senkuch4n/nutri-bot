import { describe, expect, it } from "vitest";
import { curvePoints, softPath } from "./soft-curve";

describe("curvePoints", () => {
  it("va de punta a punta, con el valor más alto arriba", () => {
    const points = curvePoints([
      { at: 0, value: 60 },
      { at: 100, value: 64 },
    ]);
    expect(points).toEqual([
      { x: 0, y: 100 },
      { x: 100, y: 0 },
    ]);
  });

  it("reparte según el tiempo, pero deja lugar entre dos fechas pegadas", () => {
    const xs = curvePoints([
      { at: 0, value: 1 },
      { at: 1, value: 2 },
      { at: 100, value: 3 },
    ]).map((p) => p.x);
    expect(xs[1]).toBeGreaterThan(10);
    expect(xs[1]).toBeLessThan(50);
    expect(xs[2]).toBeCloseTo(100);
  });

  it("sin variación va por el medio; con un solo valor, al final", () => {
    expect(curvePoints([{ at: 5, value: 70 }])).toEqual([{ x: 100, y: 50 }]);
    expect(curvePoints([{ at: 0, value: 70 }, { at: 9, value: 70 }]).map((p) => p.y)).toEqual([50, 50]);
  });
});

describe("softPath", () => {
  it("pasa por todos los puntos y con menos de dos no dibuja nada", () => {
    expect(softPath([{ x: 100, y: 50 }])).toBe("");
    expect(softPath([{ x: 0, y: 100 }, { x: 100, y: 0 }])).toBe("M0 100C45 100 55 0 100 0");
  });
});
