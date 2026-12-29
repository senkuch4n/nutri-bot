import { mix, progress } from "../math.ts";

/** Tramo de la entrega en el que se juntan los puntos y en el que se enciende la frase. */
const GATHER = [0.06, 0.93] as const;
const SPEAK = [0.42, 0.96] as const;

/** Qué hace el cierre con `shown` (0 tapado, 1 descubierto del todo). */
export function closingMotion(shown: number): { gather: number; distance: number } {
  return {
    gather: progress(shown, ...GATHER),
    // La frase usa la misma entrada que las escenas: -0.52 es "todavía no llegó" y 0, "quieta".
    distance: mix(-0.52, 0, progress(shown, ...SPEAK)),
  };
}
