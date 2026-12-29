import { isScrollKey, needsTrip, nextCheck } from "./focus-decision.ts";

const CHECK_EVERY = 80;
const MAX_TRIES = 3;

let pointerAt = -Infinity;
let intentAt = -Infinity;
let scrollAt = -Infinity;

const listen = { capture: true, passive: true };
for (const type of ["pointerdown", "pointerup"] as const) addEventListener(type, () => (pointerAt = performance.now()), listen);
for (const type of ["wheel", "touchmove"] as const) addEventListener(type, () => (intentAt = performance.now()), listen);
addEventListener(
  "keydown",
  ({ key, target }) => {
    pointerAt = -Infinity;
    // En un botón, la barra espaciadora aprieta: no mueve la página.
    if (isScrollKey(key) && !(key === " " && target instanceof HTMLButtonElement)) intentAt = performance.now();
  },
  listen,
);
addEventListener("scroll", () => (scrollAt = performance.now()), { passive: true });

interface Reveal {
  /** Si lo enfocado no se lee en la posición actual. */
  hidden: () => boolean;
  /** Lleva la página a donde sí se lee. */
  show: (target: HTMLElement) => void;
}

/** Cuando el foco llega por teclado a algo tapado o apagado, la página va hasta ahí. */
export function revealOnFocus(region: HTMLElement, { hidden, show }: Reveal): void {
  region.addEventListener("focusin", (event) => {
    const target = event.target as HTMLElement;
    const focusedAt = performance.now();
    const state = () => {
      const { top, bottom } = target.getBoundingClientRect();
      const header = document.querySelector<HTMLElement>("[data-header]")?.offsetHeight ?? 0;
      return { now: performance.now(), pointerAt, intentAt, scrollAt, hidden: top < header || bottom > innerHeight || hidden() };
    };
    if (!needsTrip(state())) return;
    show(target);

    let tries = 1;
    const check = () => {
      const next = nextCheck({ ...state(), focusedAt, focused: document.activeElement === target });
      if (next === "stop" || (next === "show" && ++tries > MAX_TRIES)) return;
      if (next === "show") show(target);
      setTimeout(check, CHECK_EVERY);
    };
    setTimeout(check, CHECK_EVERY);
  });
}
