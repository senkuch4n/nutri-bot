"use client";

import { useCallback, useLayoutEffect, useRef, type RefObject } from "react";
import { animateSingleValue, useMotionValue, useReducedMotionConfig } from "motion/react";
import { springs } from "@/lib/motion";
import { arrive } from "@/lib/soft-focus";

/** Cuánto se corre y se desenfoca la lista mientras el menú le pasa por encima. */
const LIST_SHIFT = -25;
const LIST_BLUR = 5;

/**
 * El menú entra por la derecha sobre la lista, que queda atrás y pierde el foco; vuelve por el mismo camino. Un resorte que se puede
 * dar vuelta en cualquier momento, desde donde está. En reposo no deja estilos: cómo queda lo dice templates.css.
 */
export function usePush(open: boolean, { slim, instant, list, reader }: {
  slim: boolean;
  /** Ya lo movió el navegador. */
  instant: boolean;
  list: RefObject<HTMLElement | null>;
  reader: RefObject<HTMLElement | null>;
}) {
  const reduced = useReducedMotionConfig();
  const progress = useMotionValue(open ? 1 : 0);
  const was = useRef(open);

  const paint = useCallback(
    (p: number, moving: boolean) => {
      const [under, over] = [list.current?.style, reader.current?.style];
      if (!under || !over) return;
      under.visibility = over.visibility = moving ? "visible" : "";
      under.willChange = moving ? "transform, filter" : "";
      over.willChange = moving ? "transform" : "";
      under.transform = moving ? `translateX(${p * LIST_SHIFT}%)` : "";
      under.filter = moving ? `blur(${(p * LIST_BLUR).toFixed(2)}px) brightness(${(1 - p * 0.08).toFixed(3)})` : "";
      over.transform = moving ? `translateX(${(1 - p) * 100}%)` : "";
      over.boxShadow = moving ? `0 0 2.5rem rgb(0 0 0 / ${(0.16 * p).toFixed(3)})` : "";
    },
    [list, reader],
  );

  useLayoutEffect(() => {
    const changed = was.current !== open;
    was.current = open;
    const target = open ? 1 : 0;
    if (!changed || !slim || instant || reduced) {
      progress.jump(target);
      paint(target, false);
      if (changed && slim && !instant) arrive((open ? reader : list).current!, { x: 0, y: 0, blur: 0 });
      return;
    }
    // El primer cuadro va ya: si no, por un instante se vería cómo termina.
    paint(progress.get(), true);
    const stop = progress.on("change", (p) => paint(p, true));
    animateSingleValue(progress, target, {
      ...springs.standard,
      restDelta: 0.001,
      onComplete: () => {
        stop();
        paint(target, false);
      },
    });
    return stop;
    // `instant` y `reduced` solo dicen cómo se llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slim, progress, paint]);
}
