import { describe, expect, it } from "vitest";
import { exitMotion, needsReveal, wordMotion } from "./statement-motion.ts";

const COUNT = 18;
const words = (distance: number) => Array.from({ length: COUNT }, (_, i) => wordMotion(distance, i, COUNT));

describe("el texto se enfoca y se enciende", () => {
  it("lejos de su escena, ninguna palabra empezó", () => {
    for (const { focus, light } of words(-0.6)) expect([focus, light]).toEqual([0, 0]);
  });

  it("está nítido y sin luz de paso antes de que la escena se detenga, y así queda", () => {
    for (const distance of [-0.1, 0, 0.5]) for (const { focus, light } of words(distance)) expect([focus, light]).toEqual([1, 1]);
  });

  it("entra en orden: nunca una palabra adelanta a la anterior", () => {
    for (let d = -0.6; d <= 0; d += 0.01) {
      const focus = words(d).map((w) => w.focus);
      focus.slice(1).forEach((value, i) => expect(value).toBeLessThanOrEqual(focus[i]!));
    }
  });

  it("es una ola suave: a mitad de camino hay varias palabras en movimiento, no una ni todas", () => {
    const moving = words(-0.3).filter(({ light }) => light > 0 && light < 1).length;
    expect(moving).toBeGreaterThanOrEqual(4);
    expect(moving).toBeLessThan(COUNT);
  });

  it("la luz termina después del foco: cruza letras que ya se leen", () => {
    for (let d = -0.5; d < -0.1; d += 0.01)
      for (const { focus, light } of words(d)) if (focus < 1) expect(light).toBeLessThan(1);
    expect(words(-0.3).some(({ focus, light }) => focus > 0.95 && light < 0.9)).toBe(true);
  });

  it("funciona con una sola palabra", () => {
    expect(wordMotion(-0.6, 0, 1).focus).toBe(0);
    expect(wordMotion(-0.1, 0, 1)).toEqual({ focus: 1, light: 1 });
  });
});

describe("salida", () => {
  it("con la escena quieta no toca nada", () => {
    for (const distance of [-0.3, 0, 0.04]) expect(exitMotion(distance)).toEqual({ opacity: 1, blur: 0, offset: 0 });
  });

  it("se va hacia arriba, desenfocado, y termina", () => {
    const half = exitMotion(0.11);
    expect(half.opacity).toBeGreaterThan(0);
    expect(half.opacity).toBeLessThan(1);
    expect(half.blur).toBeGreaterThan(0);
    expect(half.offset).toBeLessThan(0);
    expect(exitMotion(0.2).opacity).toBe(0);
  });

  it("es más corta que la entrada y nunca se ven dos textos a la vez", () => {
    for (let t = 0; t <= 1; t += 0.02) {
      const leaving = exitMotion(t).opacity;
      const arriving = wordMotion(t - 1, 0, COUNT).focus;
      expect(Math.min(leaving, arriving)).toBe(0);
    }
  });
});

describe("un link enfocado tiene que verse", () => {
  it("con la escena quieta, el texto está entero y no hace falta moverse", () => {
    for (const distance of [-0.1, 0, 0.05]) expect(needsReveal(distance)).toBe(false);
  });

  it("al irse, alcanza con que haya empezado a apagarse", () => {
    for (const distance of [0.06, 0.12, 0.35, 0.49, 1, 9]) expect(needsReveal(distance)).toBe(true);
  });

  it("al llegar, hasta que la última palabra esté nítida", () => {
    for (const distance of [-9, -0.6, -0.4, -0.25]) expect(needsReveal(distance)).toBe(true);
  });

  it("coincide con lo que se pinta en cada punto del recorrido", () => {
    for (let d = -1; d <= 1; d += 0.01) {
      const readable = exitMotion(d).opacity === 1 && wordMotion(d, COUNT - 1, COUNT).focus === 1;
      expect(needsReveal(d)).toBe(!readable);
    }
  });
});
