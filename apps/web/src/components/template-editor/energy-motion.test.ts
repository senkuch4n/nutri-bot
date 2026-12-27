import { describe, expect, it } from "vitest";
import { swapVariants } from "./energy-motion";

const way = (extra = {}) => ({ from: 1 as const, live: false, reduced: false, ...extra });

describe("swapVariants", () => {
  it("lo nuevo llega del lado hacia el que se fue, y lo anterior sale por el contrario", () => {
    expect(swapVariants.enter(way())).toMatchObject({ opacity: 0, x: 28 });
    expect(swapVariants.exit(way()).x).toBeLessThan(0);
    expect(swapVariants.enter(way({ from: -1 })).x).toBe(-28);
  });

  it("con movimiento reducido no hay corrimiento, solo el fundido", () => {
    expect(swapVariants.enter(way({ reduced: true }))).toEqual({ opacity: 0, x: 0 });
    expect(swapVariants.exit(way({ reduced: true }))).toMatchObject({ opacity: 0, x: 0 });
  });

  it("mientras se arrastra se ve en el acto: nunca queda el lugar vacío", () => {
    expect(swapVariants.enter(way({ live: true }))).toEqual({ opacity: 1, x: 0 });
    expect(swapVariants.exit(way({ live: true })).transition).toEqual({ duration: 0 });
  });
});
