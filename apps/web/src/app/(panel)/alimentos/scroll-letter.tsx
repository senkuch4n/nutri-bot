"use client";

import { useEffect, useState, type RefObject } from "react";
import { AnimatePresence, m, useMotionValue } from "motion/react";
import { foodInitial } from "@nutri-bot/core";
import { springs } from "@/lib/motion";

/** Lo que espera, ya quieta la lista, antes de irse. */
const LINGER_MS = 700;
const SIZE = 44;

/**
 * Letra por la que va la lista, al costado y solo mientras se scrollea. Baja según el lugar entre todos los alimentos, no
 * entre las filas ya dibujadas: así no retrocede cuando se suman más. Guarda su propio estado: la lista no se redibuja.
 */
export function ScrollLetter({ listRef, foods }: { listRef: RefObject<HTMLDivElement | null>; foods: ReadonlyArray<{ name: string }> }) {
  const [letter, setLetter] = useState<string | null>(null);
  const y = useMotionValue(0);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    let timer = 0;
    const hide = () => setLetter(null);
    const onScroll = () => {
      window.clearTimeout(timer);
      // Arriba de todo no hace falta (y es adonde vuelve sola al buscar o reordenar).
      if (list.scrollTop <= 1) return hide();
      const rows = list.querySelectorAll<HTMLElement>("[data-food]");
      const first = rows[0]?.getBoundingClientRect().top;
      const second = rows[1]?.getBoundingClientRect().top;
      if (first === undefined || second === undefined || second <= first) return;
      const pitch = second - first;
      const index = Math.min(foods.length - 1, Math.round(list.scrollTop / pitch));
      const last = foods.length * pitch - list.clientHeight;
      y.set(Math.min(1, list.scrollTop / Math.max(1, last)) * (list.clientHeight - SIZE));
      setLetter(foodInitial(foods[index]?.name ?? ""));
      timer = window.setTimeout(hide, LINGER_MS);
    };
    list.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      list.removeEventListener("scroll", onScroll);
      window.clearTimeout(timer);
      hide();
    };
  }, [listRef, foods, y]);

  return (
    <m.div aria-hidden style={{ y }} className="pointer-events-none absolute -right-4 top-0 z-30 md:-right-6">
      <AnimatePresence>
        {letter ? (
          <m.span
            key="letter"
            className="grid size-11 place-items-center rounded-full bg-[var(--brand)] text-title-3 font-medium text-white shadow-thumb"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            transition={springs.quick}
          >
            {letter}
          </m.span>
        ) : null}
      </AnimatePresence>
    </m.div>
  );
}
