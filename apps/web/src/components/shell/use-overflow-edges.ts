"use client";

import { useEffect, type RefObject } from "react";

/**
 * Marca una lista con scroll con `data-more-above` / `data-more-below` mientras quede contenido por ver de cada
 * lado: la barra de scroll no se ve y el borde se funde (sidebar-layout.css). Va directo al DOM, sin re-render.
 */
export function useOverflowEdges(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      el.toggleAttribute("data-more-above", el.scrollTop > 1);
      el.toggleAttribute("data-more-below", el.scrollHeight - el.clientHeight - el.scrollTop > 1);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    // Cambia el alto de la ventana (el) o el de la lista (su contenido).
    const observer = new ResizeObserver(update);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [ref]);
}
