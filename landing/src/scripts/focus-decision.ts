/** Un clic enfoca lo que ya se está viendo: ahí la página no se mueve. */
const POINTER_WINDOW = 700;
/** Con el scroll en marcha, lo que ahora se ve puede dejar de verse. */
const SCROLL_WINDOW = 150;
/** Entre apretar una flecha y el primer movimiento pasan unos cuadros; más, en una máquina ocupada. */
const INTENT_WINDOW = 400;

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);
export const isScrollKey = (key: string): boolean => SCROLL_KEYS.has(key);

interface Movement {
  now: number;
  /** Última tecla o rueda que mueve la página. */
  intentAt: number;
  /** Último movimiento real. */
  scrollAt: number;
  /** Si lo enfocado no se lee en la posición actual. */
  hidden: boolean;
}

const isMoving = ({ now, intentAt, scrollAt }: Movement) => now - scrollAt < SCROLL_WINDOW || now - intentAt < INTENT_WINDOW;

/** Al recibir el foco: si la página tiene que ir hasta ahí. */
export function needsTrip(state: Movement & { pointerAt: number }): boolean {
  if (state.now - state.pointerAt < POINTER_WINDOW) return false;
  return state.hidden || isMoving(state);
}

/** Después de ir: un scroll que ya venía en camino puede pasar de largo. */
export function nextCheck(state: Movement & { focusedAt: number; focused: boolean }): "wait" | "show" | "stop" {
  if (!state.focused || state.intentAt > state.focusedAt) return "stop";
  if (isMoving(state) || state.now - state.focusedAt < INTENT_WINDOW) return "wait";
  return state.hidden ? "show" : "stop";
}
