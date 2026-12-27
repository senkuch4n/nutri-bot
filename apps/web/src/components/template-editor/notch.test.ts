import { describe, expect, it } from "vitest";
import { nearestColumn, notchPath, releaseVelocity, scrubCenter, type Notch } from "./notch";

const BAND = { width: 1000, height: 100, rise: 40 };
const path = (n: Partial<Notch>) => notchPath({ ...BAND, left: 400, right: 520, ...n });
const numbers = (d: string) => (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);

describe("notchPath", () => {
  it("lejos de los bordes: sube hasta su alto y termina en el piso, con una curva de cada lado", () => {
    const d = path({});
    expect(d.startsWith("M384 100")).toBe(true); // 16 px antes: la curva del piso
    expect(d).toContain("416 60"); // la esquina de arriba
    expect(d.trim().endsWith("Z")).toBe(true);
    // No toca los bordes de la franja.
    expect(Math.min(...numbers(d))).toBeGreaterThanOrEqual(0);
    expect(d).not.toContain("1000");
  });

  it("contra el borde se abre hasta la esquina: no queda una tira de verde", () => {
    const last = path({ left: 862, right: 982 });
    expect(last).toContain("V100Z");
    expect(Math.max(...numbers(last))).toBe(1000);
    const first = path({ left: 14, right: 134 });
    expect(first.startsWith("M0 100")).toBe(true);
  });

  it("es continuo al deslizarse: un paso de 1 px no mueve ningún punto más de unos pocos", () => {
    for (let x = -10; x < 900; x += 1) {
      const [a, b] = [path({ left: x, right: x + 100 }), path({ left: x + 1, right: x + 101 })].map(numbers);
      if (a!.length !== b!.length) continue; // el mismo contorno escrito con o sin la esquina
      a!.forEach((v, i) => expect(Math.abs(v - b![i]!)).toBeLessThan(6));
    }
  });

  it("sin alto no dibuja nada", () => {
    expect(path({ rise: 0 })).toBe("");
  });
});

const COLUMNS = [{ left: 0, width: 100 }, { left: 110, width: 100 }, { left: 220, width: 100 }];

describe("soltar", () => {
  it("quieto va a la columna más cercana", () => {
    expect(nearestColumn(COLUMNS, 100, 0)).toBe(0);
    expect(nearestColumn(COLUMNS, 112, 0)).toBe(1);
    expect(nearestColumn(COLUMNS, 900, 0)).toBe(2);
  });

  it("con impulso va a donde iba, y nunca se pasa de la última", () => {
    expect(nearestColumn(COLUMNS, 60, 900)).toBe(1);
    expect(nearestColumn(COLUMNS, 270, -900)).toBe(1);
    expect(nearestColumn(COLUMNS, 270, 9000)).toBe(2);
  });

  it("la velocidad es la de los últimos 80 ms; si el puntero se quedó quieto antes de soltar, ninguna", () => {
    const samples = [{ x: 0, t: 0 }, { x: 10, t: 500 }, { x: 50, t: 540 }];
    expect(releaseVelocity(samples, 540)).toBeCloseTo(1000);
    expect(releaseVelocity(samples, 700)).toBe(0);
    expect(releaseVelocity([{ x: 5, t: 0 }], 0)).toBe(0);
  });

  it("entre la primera y la última sigue al puntero; más allá resiste", () => {
    expect(scrubCenter(COLUMNS, 130)).toBe(130);
    const past = scrubCenter(COLUMNS, 370);
    expect(past).toBeGreaterThan(270);
    expect(past).toBeLessThan(320);
    expect(scrubCenter(COLUMNS, -50)).toBeLessThan(50);
  });
});
