import { describe, expect, it } from "vitest";
import {
  CASCADE_LAST,
  MARK_BAR_STEP,
  MARK_DELAY,
  MARK_MS,
  WAVE_LAST,
  WAVE_STEP,
  arrival,
  barSpring,
  cascade,
  libraryOpacity,
  readingOpacity,
  springCurve,
  swapVariants,
  wave,
} from "./recipes-motion";

describe("paso de la biblioteca a la receta", () => {
  it("en ningún punto del recorrido se leen los dos lados a la vez", () => {
    for (let i = 0; i <= 1000; i++) {
      const p = i / 1000;
      expect(Math.min(libraryOpacity(p), readingOpacity(p))).toBeLessThanOrEqual(0.35);
    }
  });
  it("en las puntas hay un solo lado, entero", () => {
    expect([libraryOpacity(0), readingOpacity(0)]).toEqual([1, 0]);
    expect([libraryOpacity(1), readingOpacity(1)]).toEqual([0, 1]);
  });
});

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

describe("llegada", () => {
  it("la ola va en orden, y nada empieza tan tarde como para que la entrada pase de 900 ms", () => {
    expect([wave(0), wave(1), wave(2)]).toEqual([0, 1, 2]);
    expect(wave(200)).toBe(wave(WAVE_LAST));
    expect(MARK_DELAY + wave(200) * WAVE_STEP + 2 * MARK_BAR_STEP + MARK_MS).toBeLessThanOrEqual(900);
  });
  it("los ingredientes llegan de a uno, con tope", () => {
    expect(cascade(3)).toBe(3);
    expect(cascade(40)).toBe(cascade(CASCADE_LAST));
  });
});

describe("springCurve", () => {
  const values = (easing: string) => easing.replace(/^linear\(|\)$/g, "").split(", ").map(Number);
  it("sin rebote nunca se pasa; con rebote se pasa apenas; los dos empiezan en 0 y terminan en 1", () => {
    const calm = values(springCurve({ bounce: 0, visualDuration: 0.35 }).easing);
    const lively = values(springCurve({ bounce: 0.2, visualDuration: 0.35 }).easing);
    for (const v of [calm, lively]) expect([v[0], v.at(-1)]).toEqual([0, 1]);
    expect(Math.max(...calm)).toBeLessThanOrEqual(1);
    expect(Math.max(...lively)).toBeGreaterThan(1.005);
    expect(Math.max(...lively)).toBeLessThan(1.04);
  });
});

describe("barSpring", () => {
  it("cada barra tarda un poco más que la anterior; al volver, el orden es el inverso", () => {
    const d = (open: boolean) => [0, 1, 2].map((i) => barSpring(i, open).visualDuration);
    expect(d(true)).toEqual([...d(true)].sort());
    expect(d(false)).toEqual([...d(true)].reverse());
  });
});

describe("arrival", () => {
  const at = (left: number, top: number, width = 300, height = 68) => ({ left, top, width, height });
  it("se desliza si queda en su columna y del mismo tamaño", () => {
    expect(arrival(at(0, 400), at(0, 100))).toBe("glide");
    expect(arrival(at(0, 100), at(0, 100))).toBe("still");
  });
  it("si cambia de columna o de tamaño no cruza por encima de otras: aparece en su lugar", () => {
    expect(arrival(at(320, 100), at(0, 200))).toBe("grow");
    expect(arrival(at(0, 100), at(0, 100, 200, 190))).toBe("grow");
    expect(arrival(undefined, at(0, 100))).toBe("grow");
  });
});
