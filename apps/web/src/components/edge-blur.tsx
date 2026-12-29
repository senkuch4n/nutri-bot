"use client";

import { useCallback, useLayoutEffect, type RefObject } from "react";
import "./edge-blur.css";

/** Material de un cromo flotante (barra, encabezado): va adentro de él, que tiene que ser posicionado y con `z-index`. */
export function EdgeBlur({ side = "top" }: { side?: "top" | "bottom" }) {
  return (
    <div aria-hidden className={side === "top" ? "edge-blur" : "edge-blur edge-blur--bottom"}>
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

/** El borde de abajo de un área con scroll: lo que sigue se deshace en vez de cortarse. Va al lado del área, no adentro. */
export function EdgeFoot({ ref }: { ref: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={ref} className="edge-foot">
      <EdgeBlur side="bottom" />
    </div>
  );
}

/** En cuántos px de scroll aparece del todo. */
const RAMP = 24;

/**
 * Le dice a `chrome` cuánto contenido le pasa por debajo: `--edge` (0 a 1), y `data-titled` cuando el título
 * grande (`data-big-title`) ya quedó detrás. A `foot` (EdgeFoot), cuánto falta para el final. Directo en el DOM: el scroll no vuelve a dibujar nada en React. Devuelve la medida, para
 * repetirla si cambia el contenido.
 */
export function useEdgeBlur(
  scroller: RefObject<HTMLElement | null>,
  chrome: RefObject<HTMLElement | null>,
  foot?: RefObject<HTMLElement | null>,
): () => void {
  const measure = useCallback(() => {
    const [el, bar] = [scroller.current, chrome.current];
    if (!el || !bar) return;
    bar.style.setProperty("--edge", String(Math.min(1, Math.max(0, el.scrollTop / RAMP))));
    // Donde la barra de scroll ocupa lugar (Windows), el cromo no la tapa.
    const scrollbar = `${el.offsetWidth - el.clientWidth}px`;
    bar.style.setProperty("--scrollbar", scrollbar);
    if (foot?.current) {
      const left = el.scrollHeight - el.clientHeight - el.scrollTop;
      foot.current.style.setProperty("--edge", String(Math.min(1, Math.max(0, left / RAMP))));
      foot.current.style.setProperty("--scrollbar", scrollbar);
    }
    const title = el.querySelector("[data-big-title]");
    const line = bar.querySelector("[data-bar-title]");
    if (title && line) bar.toggleAttribute("data-titled", title.getBoundingClientRect().bottom < line.getBoundingClientRect().bottom);
  }, [scroller, chrome, foot]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [scroller, measure]);
  return measure;
}
