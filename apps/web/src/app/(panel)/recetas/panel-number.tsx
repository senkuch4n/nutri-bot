"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { animateSingleValue, useMotionValue, useReducedMotionConfig } from "motion/react";
import { springs } from "@/lib/motion";

/** Números sin decimales, con el punto de los miles. */
export const whole = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/**
 * Los números del panel. Como AnimatedNumber, pero escribe sobre el mismo nodo de texto: reemplazarlo en cada cuadro despierta las
 * reglas `:root:has()` de la app, que vuelven a calcular el estilo de toda la página.
 */
export function PanelNumber({ value, format }: { value: number; format: Intl.NumberFormat }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionConfig();
  const shown = useMotionValue(value);
  // React escribe solo el primer texto; después lo hace el resorte, directo en el DOM.
  const [first] = useState(() => format.format(value));
  useLayoutEffect(
    () =>
      shown.on("change", (v) => {
        const text = ref.current?.firstChild;
        const next = format.format(v);
        if (text && text.nodeValue !== next) text.nodeValue = next;
      }),
    [shown, format],
  );
  useLayoutEffect(() => {
    if (reduced) shown.jump(value);
    else if (shown.get() !== value || shown.isAnimating()) animateSingleValue(shown, value, springs.standard);
  }, [value, shown, reduced]);
  return <span ref={ref}>{first}</span>;
}
