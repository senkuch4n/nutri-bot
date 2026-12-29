"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, m, useReducedMotionConfig } from "motion/react";
import { fades, springs } from "@/lib/motion";

/**
 * Cambia un contenido por otro en el mismo lugar: el viejo se va, el nuevo entra y el alto acompaña con un resorte. No recorta (eso le
 * toca a la tarjeta que lo contiene, con `overflow: clip`), así el foco de los campos se ve entero.
 */
export function SmoothSwap({
  id,
  onSettled,
  children,
}: {
  /** Qué se está mostrando: al cambiar, se anima. */
  id: string;
  /** El alto terminó de acomodarse. */
  onSettled?: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotionConfig();
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <m.div
      initial={false}
      animate={{ height }}
      transition={reduced ? { duration: 0 } : springs.quick}
      onAnimationComplete={onSettled}
    >
      <div ref={inner} className="relative flow-root">
        <AnimatePresence initial={false} mode="popLayout">
          <m.div
            key={id}
            initial={{ opacity: 0, y: 12, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
            exit={{ opacity: 0, y: -8, filter: "blur(4px)", pointerEvents: "none", transition: fades.fast }}
            transition={springs.standard}
          >
            {children}
          </m.div>
        </AnimatePresence>
      </div>
    </m.div>
  );
}
