"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { animateSingleValue, useMotionValue, useReducedMotionConfig } from "motion/react";
import { springs } from "@/lib/motion";

/**
 * La línea que marca lo elegido viaja hasta ahí. Está adentro del botón elegido (`data-line`), así su lugar lo da el CSS desde el
 * primer cuadro; al elegir otro sale desde donde se la veía. `root` es el `offsetParent` de los botones.
 */
export function useTravelingLine(root: RefObject<HTMLElement | null>, chosen: string) {
  const reduced = useReducedMotionConfig() ?? false;
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const width = useMotionValue(0);
  const last = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const line = root.current?.querySelector<HTMLElement>("[data-line]");
    const button = line?.parentElement ?? null;
    const from = last.current;
    last.current = button;
    if (!line || !button) return;
    const paint = () => {
      const own = line.offsetWidth || 1;
      line.style.transform = `translate(${x.get()}px, ${y.get()}px) scaleX(${(own + width.get()) / own})`;
    };
    const stops = [x, y, width].map((v) => v.on("change", paint));
    if (from && from !== button) {
      // De un estante a otro los botones son otros: no hay desde dónde salir.
      const travels = from.isConnected && !reduced;
      const gaps = [
        [x, from.offsetLeft - button.offsetLeft],
        [y, from.offsetTop - button.offsetTop],
        [width, from.offsetWidth - button.offsetWidth],
      ] as const;
      for (const [value, gap] of gaps) {
        const velocity = value.getVelocity();
        value.jump(travels ? value.get() + gap : 0);
        if (travels && value.get() !== 0) animateSingleValue(value, 0, { ...springs.standard, velocity });
      }
      paint();
    }
    return () => {
      for (const stop of stops) stop();
    };
  }, [root, chosen, reduced, x, y, width]);
}
