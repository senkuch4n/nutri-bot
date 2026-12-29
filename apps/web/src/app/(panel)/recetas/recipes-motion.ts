import { springs } from "@/lib/motion";

// Movimiento de la pantalla de Recetas. Puro, sin "use client": lo importan los componentes y los tests.

/** La biblioteca ya casi no se ve cuando aparece la receta: ni dos textos encimados ni un cuadro en blanco. */
const GONE = 0.42;
const ARRIVES = 0.3;
const ARRIVED = 0.92;

const clamp = (v: number) => Math.min(1, Math.max(0, v));

/** Opacidad de cada lado a lo largo del recorrido: 0 es la biblioteca y 1, la receta. */
export const libraryOpacity = (p: number) => clamp(1 - p / GONE);
export const readingOpacity = (p: number) => clamp((p - ARRIVES) / (ARRIVED - ARRIVES));

/** De qué lado llega lo nuevo, en px: [horizontal, vertical]. Lo anterior se va hacia el lado contrario. */
export type From = readonly [x: number, y: number];

/**
 * Cambio de un contenido por otro en el mismo lugar. Lo que se va ya casi no se ve cuando aparece lo nuevo: nunca hay dos textos
 * legibles encimados. Con movimiento reducido no hay corrimiento: Motion lo aplicaría de golpe, antes del fundido.
 */
export function swapVariants(from: From, reduced: boolean) {
  const [x, y] = reduced ? [0, 0] : from;
  return {
    enter: { opacity: 0, x, y },
    center: { opacity: 1, x: 0, y: 0, transition: { ...springs.quick, delay: 0.065, opacity: { duration: 0.18, delay: 0.065 } } },
    exit: { opacity: 0, x: -x / 2, y: -y / 2, transition: { duration: 0.09, ease: "easeOut" as const } },
  };
}

// ── Llegada ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Las barritas de los estantes crecen en una ola, en orden de lectura (globals.css, .recipe-mark). En ms. */
export const MARK_DELAY = 120;
export const WAVE_STEP = 24;
export const MARK_BAR_STEP = 24;
export const MARK_MS = 440;
/** Desde esta, las que siguen crecen juntas: la entrada no se alarga con la biblioteca. */
export const WAVE_LAST = 12;
export const wave = (index: number) => Math.min(index, WAVE_LAST);

/** Los ingredientes y los pasos llegan de a uno (globals.css, .recipe-cascade); con tope, por lo mismo. */
export const CASCADE_LAST = 11;
export const cascade = (index: number) => Math.min(index, CASCADE_LAST);

// ── Resortes ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Una barra del panel yendo a su nuevo alto. Aterriza: por eso el rebote. Salen las tres juntas y llegan una después de la otra:
 * así, cambiar de receta a mitad de camino no deja a ninguna esperando.
 */
export function barSpring(index: number, open: boolean) {
  const order = open ? index : 2 - index;
  return { ...springs.fling, bounce: 0.18, visualDuration: 0.3 + order * 0.06 };
}

/**
 * Un resorte como curva de CSS o de WAAPI, para lo que corre sin React: la llegada, el puntero sobre los renglones y los que se
 * acomodan al filtrar. Las mismas dos perillas que en lib/motion.ts.
 */
export function springCurve({ bounce, visualDuration }: { bounce: number; visualDuration: number }): { easing: string; ms: number } {
  const damping = 1 - bounce;
  const speed = (2 * Math.PI) / (visualDuration * 1.2);
  const at = (t: number) => {
    if (damping >= 1) return 1 - (1 + speed * t) * Math.exp(-speed * t);
    const swing = speed * Math.sqrt(1 - damping * damping);
    return 1 - Math.exp(-damping * speed * t) * (Math.cos(swing * t) + ((damping * speed) / swing) * Math.sin(swing * t));
  };
  const end = (damping >= 1 ? 7.2 : 6 / damping) / speed;
  const points = Array.from({ length: 29 }, (_, i) => (i === 28 ? 1 : Number(at((end * i) / 28).toFixed(4))));
  return { easing: `linear(${points.join(", ")})`, ms: Math.round(end * 1000) };
}

// ── Al filtrar ───────────────────────────────────────────────────────────────────────────────────────────────────────

interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Cómo llega una receta a su lugar cuando cambian los resultados. En la misma columna se desliza, y como el orden se conserva
 * ninguna pasa por encima de otra. De una columna a otra cruzaría textos: aparece directamente en su lugar.
 */
export function arrival(before: Place | undefined, now: Place): "still" | "glide" | "grow" {
  if (!before || Math.abs(before.left - now.left) > 4) return "grow";
  if (Math.abs(before.width - now.width) > 8 || Math.abs(before.height - now.height) > 12) return "grow";
  return Math.abs(before.top - now.top) < 1 ? "still" : "glide";
}
