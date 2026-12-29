"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "@/components/ui";

/** Una hoja A4 en px (1 pt = 1 px): se dibuja así y se achica entera hasta el ancho que haya. */
const A4 = { width: 595.28, height: 841.89 };

/** La hoja de un diseño, al ancho de donde está. `children`: el lienzo dibujado en el servidor a escala 1. */
export function DesignSheet({ className, children }: { className?: string; children: ReactNode }) {
  const paper = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const [el, inner] = [paper.current, page.current];
    if (!el || !inner) return;
    const fit = () => {
      inner.style.transform = `scale(${el.clientWidth / A4.width})`;
      inner.style.visibility = "visible";
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={paper}
      aria-hidden
      inert
      style={{ aspectRatio: `${A4.width} / ${A4.height}` }}
      className={cn("pointer-events-none relative w-full select-none overflow-hidden bg-white text-black", className)}
    >
      <div ref={page} className="absolute left-0 top-0 origin-top-left" style={{ width: A4.width, height: A4.height, visibility: "hidden" }}>
        {children}
      </div>
    </div>
  );
}
