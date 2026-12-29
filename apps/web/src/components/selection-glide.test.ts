import { describe, expect, it } from "vitest";
import { glideBox } from "./selection-glide";

describe("glideBox", () => {
  it("en reposo mide lo que la fila", () => {
    expect(glideBox(200, 200, 68)).toEqual({ top: 200, height: 68, stretch: 0 });
  });

  it("bajando o subiendo, el borde de adelante no espera al de atrás", () => {
    const down = glideBox(230, 200, 68);
    expect([down.top, down.top + down.height]).toEqual([200, 298]);
    const up = glideBox(200, 230, 68);
    expect([up.top, up.top + up.height]).toEqual([200, 298]);
  });

  it("en un viaje largo el estirón tiene tope y sigue pegado al borde de adelante", () => {
    const down = glideBox(700, 100, 100);
    expect(down.height).toBeCloseTo(190);
    expect(down.top + down.height).toBeCloseTo(800);
    const up = glideBox(100, 700, 100);
    expect(up.top).toBe(100);
    expect(up.height).toBeCloseTo(190);
  });
});
