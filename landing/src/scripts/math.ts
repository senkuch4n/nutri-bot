export const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** Avance de `value` dentro de la ventana [start, end], recortado a 0..1. */
export const progress = (value: number, start: number, end: number) => clamp((value - start) / (end - start));

/** Curva suave y simétrica: el mismo recorrido de ida y de vuelta. */
export const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

export const easeOut = (t: number) => 1 - (1 - t) ** 4;

/** 0 en las puntas y 1 en el medio: la altura de un vuelo. */
export const arc = (t: number) => Math.sin(Math.PI * t);

/** Un paso de resorte. `response` en segundos; `damping` 1 no rebota. */
export function spring(value: number, velocity: number, target: number, dt: number, response: number, damping: number): [number, number] {
  const w = (2 * Math.PI) / response;
  const next = velocity + (-w * w * (value - target) - 2 * damping * w * velocity) * dt;
  return [value + next * dt, next];
}
