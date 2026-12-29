"use client";

import { useEffect, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useScrollEdge } from "@/components/shell/use-scroll-edge";
import "@/app/(panel)/plantillas/templates.css";

/** La barra de lo que se abre desde la ficha (un plan, una consulta): volver, de qué se trata cuando la nube ya pasó, y lo
 *  que se hace con el todo. Se pega al borde del diálogo (su cuerpo tiene 24 px de aire) y, sin scroll, deja ver y tocar la ✕. */
export function RecordBar({ back, passed, summary, children }: {
  back: { href: string; name: string };
  passed: boolean;
  summary: string;
  children: ReactNode;
}) {
  const { sentinelRef, scrolled } = useScrollEdge(0);
  return (
    <>
      <div ref={sentinelRef} aria-hidden className="pointer-events-none -mt-6 h-px" />
      <div
        data-scrolled={scrolled}
        data-titled={passed ? "" : undefined}
        className="material-chrome pointer-events-none sticky -top-6 z-20 -mx-6 mb-2 flex items-center gap-1 py-3 pl-6 pr-16 *:pointer-events-auto data-[scrolled=false]:bg-transparent data-[scrolled=false]:[-webkit-backdrop-filter:none] data-[scrolled=false]:[backdrop-filter:none]"
      >
        <Link
          href={back.href}
          aria-label={`Volver a ${back.name}`}
          className="press-none -ml-2 flex h-11 min-w-0 shrink items-center gap-0.5 rounded-full pl-1 pr-3 text-callout transition-colors duration-hover hover:bg-black/[0.05] pressed:opacity-60 md:h-10"
        >
          <ChevronLeft className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          <span className="truncate max-sm:hidden">{back.name}</span>
        </Link>
        <p aria-hidden className="menu-bar-title mr-auto min-w-0 flex-1 truncate px-2 text-callout tabular-nums text-muted-foreground max-md:invisible">{summary}</p>
        {children}
      </div>
    </>
  );
}

/** Si ya se scrolleó más allá de `ref`. */
export function usePassed(ref: RefObject<HTMLElement | null>) {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry) setPassed(!entry.isIntersecting && entry.boundingClientRect.bottom < window.innerHeight / 2);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return passed;
}
