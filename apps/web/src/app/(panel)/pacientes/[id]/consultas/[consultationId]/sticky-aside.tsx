"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const WIDE = "(min-width: 1024px)";
/** La barra pegada arriba (64 px, 24 de ellos sobre el aire del diálogo) y un respiro. */
const TOP_PX = 56;
const GAP_PX = 24;

/**
 * Columna lateral de la consulta (HU-017c-3): desde 1024 px acompaña al scroll (sticky) **solo si** su
 * alto entra en la ventana (o en el modal); si no, queda estática (un sticky más alto que la ventana esconde su final).
 * Se mide con `ResizeObserver` (cambia al abrir el formulario de plan o escribir notas) e `innerHeight`.
 */
export function StickyAside({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [sticky, setSticky] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mql = window.matchMedia(WIDE);
    // En el modal de la ficha, lo que scrollea es el cuerpo del diálogo, más bajo que la ventana.
    const scroller = el.closest<HTMLElement>("[data-morph-scroll-body]");
    const check = () =>
      setSticky(mql.matches && el.offsetHeight + TOP_PX + GAP_PX <= (scroller?.clientHeight ?? window.innerHeight));
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    window.addEventListener("resize", check);
    mql.addEventListener("change", check);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", check);
      mql.removeEventListener("change", check);
    };
  }, []);

  return (
    <aside ref={ref} aria-label={label} data-sticky={sticky || undefined} className={cn("min-w-0 max-lg:border-t max-lg:border-border/60 max-lg:pt-7", sticky && "sticky top-14")}>
      {children}
    </aside>
  );
}
