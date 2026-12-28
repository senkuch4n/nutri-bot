import { springs } from "@/lib/motion";

// Movimiento del panel de una receta que se está creando. Puro, sin "use client": lo importan los componentes y los tests.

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

/**
 * Una barra del panel yendo a su nuevo alto. Aterriza: por eso el rebote. Salen las tres juntas y llegan una después de la otra:
 * así, cambiar de receta a mitad de camino no deja a ninguna esperando.
 */
export function barSpring(index: number, open: boolean) {
  const order = open ? index : 2 - index;
  return { ...springs.fling, bounce: 0.18, visualDuration: 0.3 + order * 0.06 };
}
