import { describe, expect, it } from "vitest";
import { accentLayout } from "./statement.ts";

describe("la luz de un acento cruza toda la frase", () => {
  const { width, starts } = accentLayout(["Sale", "un", "turno."]);

  it("mide la frase en em: la del hero ocupa unos 5,7", () => {
    expect(width).toBeGreaterThan(5.4);
    expect(width).toBeLessThan(6);
  });

  it("cada palabra empieza donde terminó la anterior, más el espacio", () => {
    expect(starts[0]).toBe(0);
    const alone = (word: string) => accentLayout([word]).width;
    const gap = starts[1]! - alone("Sale");
    expect(gap).toBeGreaterThan(0.1);
    expect(gap).toBeLessThan(0.3);
    expect(starts[2]! - starts[1]!).toBeCloseTo(alone("un") + gap);
    expect(starts[2]! + alone("turno.")).toBeCloseTo(width);
  });

  it("cuenta lo que ocupan las letras, no cuántas son", () => {
    expect(accentLayout(["mmm"]).width).toBeGreaterThan(accentLayout(["ili"]).width * 2);
  });
});
