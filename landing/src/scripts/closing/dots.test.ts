import { describe, expect, it } from "vitest";
import { composeWordmark, gather, sampleDots, scatter, type Artwork } from "./dots.ts";

/** Un dibujo de 40×10: violeta de 0 a 10, papel de 20 a 40, y vacío en el medio. */
function artwork(): Artwork {
  const [width, height] = [40, 10];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (x >= 10 && x < 20) continue;
      data.set(x < 10 ? [75, 5, 248, 255] : [242, 241, 238, 255], (y * width + x) * 4);
    }
  return { data, width, height };
}

describe("puntos sacados del logo", () => {
  it("hay un punto por celda pintada, centrado, y ninguno en el vacío", () => {
    const dots = sampleDots(artwork(), 5, 0, 40);
    expect(dots).toHaveLength(12);
    expect(dots.some(({ x }) => x > 10 && x < 20)).toBe(false);
    expect(dots[0]).toMatchObject({ x: 2.5, y: 2.5 });
  });

  it("no deja puntos colgando del borde: hacen que una curva parezca una gota", () => {
    const art = artwork();
    // Una celda suelta pegada al bloque de la derecha.
    for (let y = 5; y < 10; y++) for (let x = 15; x < 20; x++) art.data.set([242, 241, 238, 255], (y * art.width + x) * 4);
    expect(sampleDots(art, 5, 0, 40)).toHaveLength(12);
  });

  it("distingue los signos violetas de las letras", () => {
    for (const { x, violet } of sampleDots(artwork(), 5, 0, 40)) expect(violet).toBe(x < 10);
  });

  it("en una línea ocupa todo el ancho; partido, cada renglón arranca a la izquierda y el dibujo crece", () => {
    const line = composeWordmark(artwork(), { width: 400, pitch: 20, splitAt: null });
    expect(line.height).toBe(100);
    expect(Math.max(...line.dots.map(({ x }) => x))).toBeCloseTo(390, 0);
    const stacked = composeWordmark(artwork(), { width: 400, pitch: 20, splitAt: 15 });
    expect(stacked.height).toBeGreaterThan(200);
    const second = stacked.dots.filter(({ y }) => y > stacked.height / 2);
    expect(second.every(({ violet }) => !violet)).toBe(true);
    expect(Math.max(...stacked.dots.map(({ x }) => x))).toBeLessThanOrEqual(400);
  });
});

describe("los puntos se juntan", () => {
  it("al empezar están sueltos y al terminar, en su lugar y con su color", () => {
    for (const order of [0, 0.5, 1]) {
      expect(gather(0, order)).toEqual({ travel: 0, tint: 0, alpha: 0 });
      expect(gather(1, order)).toEqual({ travel: 1, tint: 1, alpha: 1 });
    }
  });

  it("avanzan de izquierda a derecha y nunca retroceden al bajar", () => {
    let last = -1;
    for (let p = 0; p <= 1; p += 0.02) {
      expect(gather(p, 0.1).travel).toBeGreaterThanOrEqual(gather(p, 0.9).travel);
      expect(gather(p, 0.5).travel).toBeGreaterThanOrEqual(last);
      last = gather(p, 0.5).travel;
    }
  });

  it("llegan con la luz de Numa: el color cambia al final del viaje", () => {
    for (let p = 0; p <= 1; p += 0.02) {
      const { travel, tint } = gather(p, 0.5);
      expect(tint).toBeLessThanOrEqual(travel);
    }
  });

  it("la dispersión es siempre la misma para el mismo punto", () => {
    expect(scatter(7)).toEqual(scatter(7));
    expect(scatter(7)).not.toEqual(scatter(8));
  });
});
