import { clamp } from "./math.ts";

/** Las escenas de la película, en orden de aparición. */
export const SCENE = {
  hero: 0,
  deposit: 1,
  payments: 2,
  directory: 3,
  record: 4,
  plan: 5,
  templates: 6,
  designs: 7,
  assistant: 8,
  broadcast: 9,
  themes: 10,
  price: 11,
} as const;

export const LAST_SCENE = SCENE.price;

/** Cuánto queda quieta cada escena y cuánto dura la transición, en altos de pantalla. */
const HOLD = [0.1, 0.55, 0.38, 0.38, 0.42, 0.55, 0.4, 0.6, 0.45, 0.9, 1, 0.42] as const;
const TRANSITION = 0.72;

export const SCENE_START: readonly number[] = HOLD.map((_, scene) =>
  HOLD.slice(0, scene).reduce((sum, hold) => sum + hold + TRANSITION, 0),
);

export const FILM_SCREENS = SCENE_START[LAST_SCENE]! + HOLD[LAST_SCENE];

/** `scene` es fraccionario durante una transición; `hold` es el avance dentro de la escena quieta. */
export interface FilmPosition {
  scene: number;
  hold: number;
}

/** Posición de la película para un scroll medido en altos de pantalla. */
export function locate(screens: number): FilmPosition {
  const y = Math.max(0, screens);
  let scene = 0;
  while (scene < LAST_SCENE && y >= SCENE_START[scene + 1]!) scene++;
  if (scene === LAST_SCENE) return { scene, hold: 1 };
  const hold = HOLD[scene]!;
  const elapsed = y - SCENE_START[scene]!;
  if (elapsed <= hold) return { scene, hold: elapsed / hold };
  return { scene: scene + clamp((elapsed - hold) / TRANSITION, 0, 0.9999), hold: 1 };
}

// Un solo eje continuo: cada escena aporta 1 de quietud y 1 de transición.
function toAxis({ scene, hold }: FilmPosition): number {
  const whole = Math.floor(scene);
  return scene === whole ? whole * 2 + hold : whole * 2 + 1 + (scene - whole);
}

function fromAxis(axis: number): FilmPosition {
  const whole = Math.floor(axis / 2);
  const rest = axis - whole * 2;
  return rest <= 1 ? { scene: whole, hold: rest } : { scene: whole + rest - 1, hold: 1 };
}

/** El scroll manda; este suavizado solo cubre los saltos de la rueda. */
export function approach(from: FilmPosition, to: FilmPosition, seconds: number): { position: FilmPosition; settled: boolean } {
  const target = toAxis(to);
  const start = toAxis(from);
  const next = start + (target - start) * (1 - Math.exp(-seconds * 16));
  const settled = Math.abs(target - next) < 0.0006;
  return { position: settled ? to : fromAxis(next), settled };
}
