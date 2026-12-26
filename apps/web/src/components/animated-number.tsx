"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { animateSingleValue, useMotionValue, useReducedMotionConfig } from "motion/react";
import { springs } from "@/lib/motion";

const formats = [0, 1, 2].map((digits) => new Intl.NumberFormat("es-AR", { maximumFractionDigits: digits }));

/**
 * Número que rueda hasta el nuevo valor desde el que se ve, aunque cambie a mitad de camino. Solo rueda cuando cambia
 * `of` (otra cosa medida); si cambia el valor de la misma, como al arrastrar la porción, sigue al dedo sin demora.
 */
export function AnimatedNumber({ value, of, digits = 1 }: { value: number; of: string; digits?: 0 | 1 | 2 }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionConfig();
  const shown = useMotionValue(value);
  const measured = useRef(of);
  const format = formats[digits] as Intl.NumberFormat;
  // React escribe solo el primer texto; después lo hace el resorte, directo en el DOM.
  const [first] = useState(() => format.format(value));

  useLayoutEffect(
    () =>
      shown.on("change", (v) => {
        if (ref.current) ref.current.textContent = format.format(v);
      }),
    [shown, format],
  );
  useLayoutEffect(() => {
    const other = measured.current !== of;
    measured.current = of;
    if (!other || reduced) {
      shown.jump(value);
      return;
    }
    animateSingleValue(shown, value, springs.standard);
    // `reduced` solo decide cómo se llega: si cambia, no hay nada que mover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, of, shown]);

  return <span ref={ref}>{first}</span>;
}
