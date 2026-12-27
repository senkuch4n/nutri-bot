"use client";

import { useCallback, useLayoutEffect, type RefObject } from "react";
import "./edge-blur.css";

/** Material de un cromo flotante (barra, encabezado): va adentro de él, que tiene que ser posicionado y con `z-index`. */
export function EdgeBlur() {
  return (
    <div aria-hidden className="edge-blur">
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

/** En cuántos px de scroll aparece del todo. */
const RAMP = 24;

/**
 * Le dice a `chrome` cuánto contenido le pasa por debajo: `--edge` (0 a 1), y `data-titled` cuando el título
 * grande (`data-big-title`) ya quedó detrás. Directo en el DOM: el scroll no vuelve a dibujar nada en React. Devuelve la medida, para
 * repetirla si cambia el contenido.
 */
export function useEdgeBlur(scroller: RefObject<HTMLElement | null>, chrome: RefObject<HTMLElement | null>): () => void {
  const measure = useCallback(() => {
    const [el, bar] = [scroller.current, chrome.current];
    if (!el || !bar) return;
    bar.style.setProperty("--edge", String(Math.min(1, Math.max(0, el.scrollTop / RAMP))));
    // Donde la barra de scroll ocupa lugar (Windows), el cromo no la tapa.
    bar.style.setProperty("--scrollbar", `${el.offsetWidth - el.clientWidth}px`);
    const title = el.querySelector("[data-big-title]");
    const line = bar.querySelector("[data-bar-title]");
    if (title && line) bar.toggleAttribute("data-titled", title.getBoundingClientRect().bottom < line.getBoundingClientRect().bottom);
  }, [scroller, chrome]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [scroller, measure]);
  return measure;
}
