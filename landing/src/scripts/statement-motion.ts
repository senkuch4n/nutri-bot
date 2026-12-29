import { easeOut, mix, progress } from "./math.ts";

/** Tramo del viaje (en distancia a la escena) en el que entra el texto. */
const ENTER_FROM = -0.52;
const ENTER_TO = -0.1;
/** Qué parte de la entrada usa cada palabra: el resto es el escalonado entre la primera y la última. */
const WORD_SPAN = 0.42;

export interface WordMotion {
  /** 0 borrosa y transparente, 1 nítida. */
  focus: number;
  /** Recorrido de la luz por las letras: 1 cuando ya pasó y queda el color final. */
  light: number;
}

/** Una palabra del texto a `distance` de su escena (negativa al llegar). El título va primero. */
export function wordMotion(distance: number, index: number, count: number): WordMotion {
  const entered = progress(distance, ENTER_FROM, ENTER_TO);
  const start = count > 1 ? (index / (count - 1)) * (1 - WORD_SPAN) : 0;
  const own = progress(entered, start, start + WORD_SPAN);
  // Primero se enfoca; la luz la cruza cuando ya se lee.
  return { focus: easeOut(progress(own, 0, 0.72)), light: progress(own, 0.12, 1) };
}

export interface ExitMotion {
  opacity: number;
  /** 0 nítido, 1 el desenfoque máximo. */
  blur: number;
  offset: number;
}

/** La salida es del texto entero y más corta que la entrada. */
export function exitMotion(distance: number): ExitMotion {
  const left = progress(distance, 0.05, 0.18);
  return { opacity: 1 - left, blur: left, offset: mix(0, -1, left) };
}

/** Si a esa distancia el texto, o sus links, no se ven enteros. La última palabra es la última en llegar. */
export function needsReveal(distance: number): boolean {
  return exitMotion(distance).opacity < 1 || wordMotion(distance, 1, 2).focus < 1;
}
