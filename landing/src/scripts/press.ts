/** Cuánto puede temblar el dedo sin que deje de ser un toque, en px. */
const SLOP = 12;
/** Un scroll de más que esto con el dedo apoyado ya es otra cosa. */
const SCROLL_SLOP = 4;
/** El clic del navegador llega detrás del toque; más tarde ya es de otra acción. */
const CLICK_WINDOW = 700;

interface Release {
  pointerType: string;
  /** Lo más lejos que estuvo del punto donde empezó. */
  farthest: number;
  /** Si soltó sobre el mismo botón. */
  inside: boolean;
  scrolled: number;
}

/** El celular se mueve durante el vuelo: importa dónde empezó el toque, no qué quedó debajo al soltar. */
export function isTap({ pointerType, farthest, inside, scrolled }: Release): boolean {
  if (Math.abs(scrolled) > SCROLL_SLOP) return false;
  return farthest <= SLOP || (pointerType === "mouse" && inside);
}

/** Los clics del teclado y de las ayudas técnicas valen; el que sigue a un toque ya resuelto, no. */
export function acceptsClick({ detail, sincePress }: { detail: number; sincePress: number }): boolean {
  return detail === 0 || sincePress > CLICK_WINDOW;
}

/** Llama a `choose` una sola vez por activación: con dedo, mouse, teclado o lector de pantalla. */
export function onPress(buttons: readonly HTMLButtonElement[], choose: (index: number) => void): void {
  let press: { id: number; index: number; x: number; y: number; scroll: number; farthest: number } | null = null;
  let resolvedAt = -Infinity;

  const track = ({ pointerId, clientX, clientY }: PointerEvent) => {
    if (press?.id === pointerId) press.farthest = Math.max(press.farthest, Math.hypot(clientX - press.x, clientY - press.y));
  };
  const drop = () => {
    press = null;
    resolvedAt = performance.now();
  };
  const cancel = ({ pointerId }: PointerEvent) => {
    if (press?.id === pointerId) drop();
  };

  buttons.forEach((button, index) => {
    button.addEventListener("pointerdown", ({ pointerId, isPrimary, button: which, ctrlKey, clientX: x, clientY: y }) => {
      if (isPrimary && which === 0 && !ctrlKey) press = { id: pointerId, index, x, y, scroll: scrollY, farthest: 0 };
    });
    button.addEventListener("click", ({ detail }) => {
      if (acceptsClick({ detail, sincePress: performance.now() - resolvedAt })) choose(index);
    });
  });
  // Un segundo dedo, donde sea, es otro gesto (ampliar, por ejemplo): el toque pendiente ya no elige.
  addEventListener("pointerdown", ({ isPrimary }) => press && !isPrimary && drop(), { capture: true, passive: true });
  addEventListener("pointermove", track, { passive: true });
  addEventListener("pointercancel", cancel);
  addEventListener("pointerup", (event) => {
    if (press?.id !== event.pointerId) return;
    track(event);
    const { index, farthest, scroll } = press;
    const inside = buttons[index]!.contains(document.elementFromPoint(event.clientX, event.clientY));
    cancel(event);
    if (isTap({ pointerType: event.pointerType, farthest, inside, scrolled: scrollY - scroll })) choose(index);
  });
}
