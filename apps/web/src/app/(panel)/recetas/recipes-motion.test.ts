import { describe, expect, it } from "vitest";
import { barSpring, swapVariants } from "./recipes-motion";

describe("swapVariants", () => {
  it("lo nuevo llega de un lado y lo anterior se va para el otro", () => {
    const v = swapVariants([24, -10], false);
    expect(v.enter).toMatchObject({ opacity: 0, x: 24, y: -10 });
    expect(v.exit).toMatchObject({ opacity: 0, x: -12, y: 5 });
  });
  it("con movimiento reducido solo se funde: nada se corre", () => {
    const v = swapVariants([24, -10], true);
    for (const state of [v.enter, v.center, v.exit]) expect([Math.abs(state.x), Math.abs(state.y)]).toEqual([0, 0]);
    expect([v.enter.opacity, v.center.opacity, v.exit.opacity]).toEqual([0, 1, 0]);
  });
});

describe("barSpring", () => {
  it("cada barra tarda un poco más que la anterior; al volver, el orden es el inverso", () => {
    const d = (open: boolean) => [0, 1, 2].map((i) => barSpring(i, open).visualDuration);
    expect(d(true)).toEqual([...d(true)].sort());
    expect(d(false)).toEqual([...d(true)].reverse());
  });
});
