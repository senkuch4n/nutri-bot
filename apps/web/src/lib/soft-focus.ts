// Cambiar un contenido por otro como en las apps de Apple: lo que se va pierde el foco (borroso y tenue) mientras lo que llega
// lo toma, cada uno por el lado hacia el que se avanza. Web Animations sobre opacity, transform y filter; al terminar no queda
// ningún estilo puesto, así el texto en reposo es nítido. Nada de esto bloquea: se puede volver a cambiar en cualquier momento.

import { durations, easings } from "./design-tokens";

/** De dónde llega (o hacia dónde se va), en px, y cuánto se desenfoca. */
export interface Travel {
  x: number;
  y: number;
  blur: number;
}

/** Dos cambios más juntos que esto son una flecha apretada: el segundo no se anima. */
export const HURRY_MS = 160;

/** Mide el apuro: con una tecla apretada cada paso se ve ya, nítido y sin cola. */
export class Pace {
  private last = -Infinity;
  hurried(now: number = performance.now()): boolean {
    const hurried = now - this.last < HURRY_MS;
    this.last = now;
    return hurried;
  }
}

/**
 * Un resorte críticamente amortiguado como curva de CSS, para que lo corra el compositor. `visualDuration` es el de lib/motion.ts
 * (misma frecuencia que Motion). Se corta donde ya no se ve moverse.
 */
export function springEasing(visualDuration: number): { easing: string; duration: number } {
  const omega = (2 * Math.PI) / (visualDuration * 1.2);
  const seconds = 7 / omega;
  const at = (t: number) => 1 - (1 + omega * t) * Math.exp(-omega * t);
  const steps = 24;
  const values = Array.from({ length: steps + 1 }, (_, i) => (i === steps ? 1 : Number(at((i / steps) * seconds).toFixed(4))));
  return { easing: `linear(${values.join(", ")})`, duration: Math.round(seconds * 1000) };
}

const move = (x: number, y: number) => `translate(${x}px, ${y}px)`;

export function arriveFrames({ x, y, blur }: Travel, reduced: boolean): PropertyIndexedKeyframes {
  if (reduced) return { opacity: [0, 1] };
  return { opacity: [0, 1], filter: [`blur(${blur}px)`, "blur(0px)"], transform: [move(x, y), move(0, 0)] };
}

/** `now`: el estilo que se está viendo. */
export function leaveFrames({ x, y, blur }: Travel, now: { opacity: string; filter: string; transform: string }): PropertyIndexedKeyframes {
  return {
    opacity: [Number(now.opacity), 0],
    filter: [now.filter === "none" ? "blur(0px)" : now.filter, `blur(${blur}px)`],
    transform: [now.transform === "none" ? move(0, 0) : now.transform, move(x, y)],
  };
}

export const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const STANDARD = springEasing(0.3);
const QUICK = springEasing(0.18);
/** `linear()` falta en navegadores de antes de 2024: ahí va la curva de siempre. */
const timing = (spring: typeof STANDARD) =>
  CSS.supports("transition-timing-function", "linear(0, 1)") ? spring : { easing: easings.out, duration: spring.duration / 1.5 };

/**
 * El desenfoque y la opacidad van cada uno por su curva, para que se vea el foco y no un fundido: lo que se va primero se desenfoca,
 * todavía entero, y después se apaga; lo que llega se ve enseguida, todavía borroso, y después se enfoca de a poco.
 */
export const FOCUS = {
  leave: { ms: 220, opacity: "cubic-bezier(0.55, 0, 0.7, 1)", blur: "cubic-bezier(0.2, 0.6, 0.4, 1)" },
  arrive: { opacity: { ms: 130, easing: "ease-out" }, blur: STANDARD },
};

/** Toma el foco. Con movimiento reducido, solo aparece. */
export function arrive(el: Element, from: Travel, delay = 0): void {
  settle(el);
  const reduced = prefersReducedMotion();
  const { opacity, ...rest } = arriveFrames(from, reduced);
  const { ms, easing } = FOCUS.arrive.opacity;
  // Sin copia que se vaya, esperar sería mostrar un hueco.
  el.animate({ opacity } as PropertyIndexedKeyframes, { duration: reduced ? durations.fade : ms, delay: reduced ? 0 : delay, easing, fill: "backwards" });
  if (!reduced) el.animate(rest, { ...timing(FOCUS.arrive.blur), delay, fill: "backwards" });
}

/** Va desde donde se lo veía hasta su lugar. `quick`: para lo que tiene que correrse antes de que llegue otra cosa. */
export function glideFrom(el: Element, x: number, y: number, quick = false): void {
  if ((x === 0 && y === 0) || prefersReducedMotion()) return;
  el.animate({ transform: [move(x, y), move(0, 0)] }, timing(quick ? QUICK : STANDARD));
}

/** Corta lo que se esté animando: queda como tiene que quedar. */
export function settle(el: Element): void {
  for (const animation of el.getAnimations()) if (!(animation instanceof CSSTransition)) animation.cancel();
}

const asSeen = ({ opacity, filter, transform }: CSSStyleDeclaration) => ({ opacity, filter, transform });

/**
 * Deja en `layer` una copia de `el` como se la ve ahora (también a mitad de otra animación), que no se lee ni se toca. `parts` son
 * los elementos de adentro que se animan por separado.
 */
export function leaveBehind(el: HTMLElement, layer: HTMLElement, parts?: string): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  if (parts) {
    const copies = copy.querySelectorAll<HTMLElement>(parts);
    el.querySelectorAll<HTMLElement>(parts).forEach((part, i) => {
      if (part.getAnimations().length > 0) Object.assign(copies[i]!.style, asSeen(getComputedStyle(part)));
    });
  }
  if (el.getAnimations().length > 0) {
    Object.assign(copy.style, asSeen(getComputedStyle(el)));
    settle(el); // El lugar se mide sin el recorrido, que ya va en el estilo.
  }
  const box = el.getBoundingClientRect();
  const home = layer.getBoundingClientRect();
  copy.removeAttribute("id");
  for (const part of copy.querySelectorAll("[id]")) part.removeAttribute("id");
  copy.setAttribute("aria-hidden", "true");
  copy.inert = true;
  Object.assign(copy.style, {
    position: "absolute", margin: "0", pointerEvents: "none",
    left: `${box.left - home.left}px`, top: `${box.top - home.top}px`, width: `${box.width}px`, height: `${box.height}px`,
  });
  layer.append(copy);
  return copy;
}

/** Pierde el foco y se va del todo. Es para copias (leaveBehind). */
export function leave(copy: HTMLElement, to: Travel, duration = FOCUS.leave.ms): void {
  const { opacity, ...rest } = leaveFrames(to, getComputedStyle(copy));
  copy.animate(rest, { duration, easing: FOCUS.leave.blur, fill: "forwards" });
  copy.animate({ opacity } as PropertyIndexedKeyframes, { duration, easing: FOCUS.leave.opacity, fill: "forwards" }).finished.then(
    () => copy.remove(),
    () => copy.remove(),
  );
}
