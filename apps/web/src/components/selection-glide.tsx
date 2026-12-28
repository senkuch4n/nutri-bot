"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { m, useMotionValue, useReducedMotionConfig, useSpring, useTransform } from "motion/react";
import { BrandSurface } from "@/components/brand-surface";
import { cn } from "@/components/ui";

/** El borde que va adelante llega primero y apenas se pasa; el de atrás lo sigue. */
export const LEAD = { stiffness: 380, damping: 32, mass: 1 };
export const TRAIL = { stiffness: 190, damping: 27, mass: 1 };
/** Estirón máximo, en altos de fila: en un viaje largo no llega a pintar media lista. */
const MAX_STRETCH = 0.9;

/** Dónde se dibuja: `lead` y `trail` son el `top` de la fila visto por cada borde. */
export function glideBox(lead: number, trail: number, height: number): { top: number; height: number; stretch: number } {
  const max = height * MAX_STRETCH;
  const gap = Math.max(-max, Math.min(max, trail - lead));
  return { top: lead + Math.min(0, gap), height: height + Math.abs(gap), stretch: height > 0 ? Math.abs(gap) / height : 0 };
}

/**
 * Fondo de marca de la fila elegida de una lista vertical. Es uno solo y vive detrás de los textos: al elegir otra
 * fila se estira hacia ella como una gota y se recompone. Va adentro de un contenedor `relative isolate`; la fila se
 * marca con `data-glide={id}` y tiene que ser hija directa en posición (su `offsetParent` es el contenedor).
 */
export function SelectionGlide({ active, order, className }: {
  active: string | null;
  /** Si las filas cambian de lugar sin que cambie el alto de la lista: algo distinto en cada orden. */
  order?: string;
  className?: string;
}) {
  const reduced = useReducedMotionConfig();
  const ref = useRef<HTMLSpanElement>(null);
  const [row, setRow] = useState<HTMLElement | null>(null);
  const placed = useRef(false);
  const lead = useSpring(0, LEAD);
  const trail = useSpring(0, TRAIL);
  const size = useMotionValue(0);
  const box = useTransform([lead, trail, size], ([l, t, h]: number[]) => glideBox(l!, t!, h!));
  const y = useTransform(box, (b) => b.top);
  const height = useTransform(box, (b) => b.height);
  const scaleX = useTransform(box, (b) => 1 - b.stretch * 0.035);

  useLayoutEffect(() => {
    const list = ref.current?.parentElement;
    if (!list) return;
    const place = () => {
      const el = active === null ? null : list.querySelector<HTMLElement>(`:scope > [data-glide="${CSS.escape(active)}"]`);
      setRow(el);
      if (!el) {
        placed.current = false;
        return;
      }
      size.set(el.offsetHeight);
      // La primera vez, o si reaparece, nace en su lugar.
      const move = placed.current && !reduced ? "set" : "jump";
      lead[move](el.offsetTop);
      trail[move](el.offsetTop);
      placed.current = true;
    };
    place();
    // Cambió el alto de la lista: una búsqueda, una fila nueva o el ancho de la ventana.
    const observer = new ResizeObserver(place);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, order, reduced, lead, trail, size]);

  return (
    <m.span
      ref={ref}
      aria-hidden
      className={cn("pointer-events-none absolute inset-x-0 top-0 -z-10 transition-opacity duration-300", !row && "opacity-0", className)}
      style={{ y, height, scaleX }}
    >
      <BrandSurface as="span" track={row} className="block size-full rounded-[inherit]" />
    </m.span>
  );
}
