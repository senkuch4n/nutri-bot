"use client";

import { useEffect, type CSSProperties, type ReactNode } from "react";
import { m, useReducedMotionConfig, useSpring } from "motion/react";
import { cn } from "@/lib/utils";

/** Sin rebote y con respuesta lenta: la nube acompaña al puntero, no lo persigue. */
const FOLLOW = { stiffness: 60, damping: 18, mass: 1 };
/** Cuánto se corre la nube, como fracción del tamaño de la tarjeta (el margen de .brand-cloud es 0.3). */
const REACH = 0.28;

/** Tarjeta con la nube de color de la marca, que se acerca al puntero y vuelve sola al salir. */
export function BrandSurface({
  as: Tag = "section",
  className,
  style,
  track,
  swell = 1,
  children,
}: {
  /** "span" cuando va adentro de un botón. */
  as?: "section" | "div" | "span";
  className?: string;
  style?: CSSProperties;
  /** Elemento cuyo puntero sigue la nube, cuando la superficie es un fondo que no lo recibe. */
  track?: HTMLElement | null;
  /** Tamaño de la nube (1 = normal, no menos): crece o se achica con un resorte cuando cambia. */
  swell?: number;
  children?: ReactNode;
}) {
  const reduced = useReducedMotionConfig();
  const x = useSpring(0, FOLLOW);
  const y = useSpring(0, FOLLOW);
  const scale = useSpring(swell, FOLLOW);

  useEffect(() => {
    if (reduced) scale.jump(swell);
    else scale.set(swell);
  }, [swell, reduced, scale]);

  function follow(e: { pointerType: string; clientX: number; clientY: number }, area: HTMLElement) {
    if (reduced || e.pointerType !== "mouse") return;
    const box = area.getBoundingClientRect();
    x.set(((e.clientX - box.left) / box.width - 0.5) * 2 * REACH * box.width);
    y.set(((e.clientY - box.top) / box.height) * REACH * box.height);
  }

  function release() {
    x.set(0);
    y.set(0);
  }

  useEffect(() => {
    if (!track) return;
    const move = (e: PointerEvent) => follow(e, track);
    track.addEventListener("pointermove", move);
    track.addEventListener("pointerleave", release);
    return () => {
      track.removeEventListener("pointermove", move);
      track.removeEventListener("pointerleave", release);
    };
    // follow y release solo usan los springs (estables) y `reduced`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, reduced]);

  return (
    <Tag
      className={cn("brand-surface", className)}
      style={style}
      onPointerMove={(e) => follow(e, e.currentTarget)}
      onPointerLeave={release}
    >
      <m.span aria-hidden className="brand-cloud" style={{ x, y, scale }} />
      {children}
    </Tag>
  );
}
