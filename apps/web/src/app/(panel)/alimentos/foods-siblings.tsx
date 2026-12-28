"use client";

import { useEffect, useRef } from "react";
import { useReducedMotionConfig } from "motion/react";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { useTravelingLine } from "./foods-line";
import { groupNameIn } from "./foods-shelf";

/** Los grupos del estante, en el encabezado del que está abierto: se pasa de uno a otro sin volver. Si no entran, se deslizan. */
export function FoodsSiblings({
  shelf,
  groups,
  current,
  onPick,
}: {
  shelf: string;
  groups: readonly string[];
  current: string;
  onPick: (group: string) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const reduced = useReducedMotionConfig() ?? false;
  useTravelingLine(nav, current);

  // El borde se funde del lado en el que hay más.
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const update = () => {
      el.toggleAttribute("data-more-before", el.scrollLeft > 1);
      el.toggleAttribute("data-more-after", el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [shelf, groups.length]);

  // El elegido queda a la vista, con los de al lado asomando.
  const arrived = useRef(false);
  useEffect(() => {
    const el = nav.current;
    const on = el?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!el || !on) return;
    const left = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
    el.scrollTo({ left, behavior: arrived.current && !reduced ? "smooth" : "auto" });
    arrived.current = true;
  }, [current, reduced]);

  return (
    <nav ref={nav} aria-label={`Grupos de ${shelf}`} className="foods-siblings">
      {groups.map((group) => {
        const on = group === current;
        return (
          <button
            key={group}
            type="button"
            aria-label={foodGroupShortLabel(group)}
            aria-current={on ? "true" : undefined}
            onClick={() => {
              if (!on) onPick(group);
            }}
          >
            {on ? <span data-line aria-hidden /> : null}
            {groupNameIn(group, shelf)}
          </button>
        );
      })}
    </nav>
  );
}
