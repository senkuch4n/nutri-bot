"use client";

import type { CSSProperties, PointerEvent, ReactNode } from "react";
import { m, useReducedMotionConfig, useSpring } from "motion/react";
import { cn } from "@/lib/utils";

/** Sin rebote y con respuesta lenta: la nube acompaña al puntero, no lo persigue. */
const FOLLOW = { stiffness: 60, damping: 18, mass: 1 };
/** Cuánto se corre la nube, como fracción del tamaño de la tarjeta (el margen de .brand-cloud es 0.3). */
const REACH = 0.28;

/** Tarjeta con la nube de color de la marca, que se acerca al puntero y vuelve sola al salir. */
export function BrandSurface({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  const reduced = useReducedMotionConfig();
  const x = useSpring(0, FOLLOW);
  const y = useSpring(0, FOLLOW);

  function follow(e: PointerEvent<HTMLElement>) {
    if (reduced || e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    x.set(((e.clientX - box.left) / box.width - 0.5) * 2 * REACH * box.width);
    y.set(((e.clientY - box.top) / box.height) * REACH * box.height);
  }

  function release() {
    x.set(0);
    y.set(0);
  }

  return (
    <section className={cn("brand-surface", className)} style={style} onPointerMove={follow} onPointerLeave={release}>
      <m.div aria-hidden className="brand-cloud" style={{ x, y }} />
      {children}
    </section>
  );
}
