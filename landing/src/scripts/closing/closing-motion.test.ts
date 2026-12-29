import { describe, expect, it } from "vitest";
import { wordMotion } from "../statement-motion.ts";
import { closingMotion } from "./closing-motion.ts";

const lastWord = (shown: number) => wordMotion(closingMotion(shown).distance, 1, 2);

describe("el cierre aparece por partes", () => {
  it("con la noche tapada no hay puntos ni frase", () => {
    expect(closingMotion(0).gather).toBe(0);
    expect(wordMotion(closingMotion(0).distance, 0, 2)).toEqual({ focus: 0, light: 0 });
  });

  it("la frase espera a que se levante la hoja: a un tercio todavía no empezó, y los puntos sí", () => {
    const { gather, distance } = closingMotion(0.35);
    expect(gather).toBeGreaterThan(0);
    expect(wordMotion(distance, 0, 2)).toEqual({ focus: 0, light: 0 });
  });

  it("a mitad de la entrega la frase todavía no se lee entera", () => {
    expect(lastWord(0.6).focus).toBeLessThan(1);
  });

  it("descubierto del todo, el logo está armado y la frase nítida", () => {
    expect(closingMotion(1).gather).toBe(1);
    expect(lastWord(1)).toEqual({ focus: 1, light: 1 });
  });
});
