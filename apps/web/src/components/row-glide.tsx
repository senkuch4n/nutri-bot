"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotionConfig, useSpring } from "motion/react";
import { BrandSurface } from "@/components/brand-surface";
import { LEAD, TRAIL, glideBox } from "@/components/selection-glide";
import { cn } from "@/components/ui";

/**
 * La nube de marca, una sola, detrás de la fila elegida: viaja hasta ella como una gota, igual que en Mensajes (selection-glide.tsx).
 * No es ese componente porque acá las filas están adentro de su grupo y se mueven al buscar. `row` es el id de la fila en el DOM, o null
 * si la elegida no se ve (la que sale al buscar sigue un rato en el DOM). `order`: algo distinto cada vez que cambian de lugar.
 */
export function RowGlide({ row: id, order }: { row: string | null; order: unknown }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionConfig();
  const [row, setRow] = useState<HTMLElement | null>(null);
  const lead = useSpring(0, LEAD);
  const trail = useSpring(0, TRAIL);
  const size = useRef(0);
  /** Dónde va; null si no se ve. */
  const target = useRef<number | null>(null);

  // Directo en el DOM: al cargar, la fila se mide antes de que Motion esté escuchando, y ese primer lugar se perdía.
  const draw = useCallback(() => {
    if (!ref.current) return;
    const { top, height, stretch } = glideBox(lead.get(), trail.get(), size.current);
    ref.current.style.height = `${height}px`;
    ref.current.style.transform = `translateY(${top}px) scaleX(${1 - stretch * 0.035})`;
  }, [lead, trail]);
  useLayoutEffect(() => {
    const stops = [lead.on("change", draw), trail.on("change", draw)];
    return () => stops.forEach((stop) => stop());
  }, [lead, trail, draw]);

  useLayoutEffect(() => {
    // La lista se busca desde acá: su propia ref se completa después de este efecto.
    const root = ref.current?.parentElement;
    if (!root) return;
    const place = (move: boolean) => {
      const el = id === null ? null : document.getElementById(id);
      setRow(el);
      const top = el ? offsetIn(el, root) : null;
      const before = target.current;
      target.current = top;
      if (!el || top === null) return;
      size.current = el.offsetHeight;
      if (top === before) return draw();
      // La primera vez, o si reaparece, nace en su lugar.
      const how = move && before !== null && !reduced ? "set" : "jump";
      lead[how](top);
      trail[how](top);
      draw();
    };
    place(true);
    // Otro ancho, o la tipografía que llega, cambian los renglones de los nombres largos.
    const observer = new ResizeObserver(() => place(false));
    observer.observe(root);
    return () => observer.disconnect();
  }, [id, order, reduced, lead, trail, draw]);

  return (
    <span
      ref={ref}
      aria-hidden
      data-row-glide
      className={cn("pointer-events-none absolute inset-x-3 top-0 -z-10 transition-opacity duration-200 max-md:hidden", !row && "opacity-0")}
    >
      {/* La fila es más baja que en Mensajes: con la nube entera, su centro queda cortado en el borde y parece una mancha. */}
      <BrandSurface
        as="span"
        track={row}
        className="block size-full rounded-2xl more-contrast:border more-contrast:border-input forced-colors:border [&>.brand-cloud]:opacity-75"
      />
    </span>
  );
}

/** El lugar de un elemento en la lista, sin contar por dónde va si se está moviendo. */
function offsetIn(el: HTMLElement, root: HTMLElement): number {
  let top = 0;
  for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
  return top;
}
