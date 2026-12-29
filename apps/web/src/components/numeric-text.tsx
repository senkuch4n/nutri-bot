"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Pace, arrive, glideFrom, leave, leaveBehind, prefersReducedMotion, settle } from "@/lib/soft-focus";
import { cn } from "@/lib/utils";

/** Lo que tarda cada cifra después de la anterior, en ms. */
const STEP = 18;
/** Lo que tarda en irse una cifra y lo que espera la nueva, en ms: se cruzan cuando las dos están borrosas. */
const LEAVE = 170;
const WAIT = 50;

/**
 * Un número que cambia cifra por cifra: la que cambia sale desenfocándose y la nueva toma su lugar, hacia arriba si sube y hacia
 * abajo si baja; las que no cambian se quedan. Lo que lleva detrás (`children`: su unidad) acompaña el ancho.
 */
export function NumericText({ value, text, className, children }: { value: number; text: string; className?: string; children?: ReactNode }) {
  const row = useRef<HTMLSpanElement>(null);
  const tail = useRef<HTMLSpanElement>(null);
  const before = useRef<{ text: string; value: number; width: number; lefts: number[] } | null>(null);
  const [pace] = useState(() => new Pace());

  useLayoutEffect(() => {
    const [digits, unit] = [row.current, tail.current];
    const was = before.current;
    if (!digits || was?.text === text) return;
    for (const old of digits.querySelectorAll("[data-old]")) old.remove();
    const slots = [...digits.children] as HTMLElement[];
    const { width, height } = digits.getBoundingClientRect();
    // Por dónde va la unidad, si todavía se estaba moviendo.
    const shift = unit ? new DOMMatrix(getComputedStyle(unit).transform).m41 : 0;
    before.current = { text, value, width, lefts: slots.map((slot) => slot.offsetLeft) };
    for (const el of [...slots.map((slot) => slot.firstElementChild!), unit]) if (el) settle(el);
    if (!was || pace.hurried() || prefersReducedMotion()) return;

    const side = value >= was.value ? 1 : -1;
    const travel = { y: side * height * 0.4, blur: 6 };
    let changed = 0;
    // Las que salen, desde donde estaban: el punto es más angosto y corre a las que siguen.
    [...was.text].forEach((char, i) => {
      if (char === text[i]) return;
      const old = leaveBehind(slots[0]!, digits);
      old.textContent = char;
      old.dataset.old = "";
      Object.assign(old.style, { left: `${was.lefts[i]}px`, width: "auto" });
      leave(old, { x: 0, y: -travel.y, blur: travel.blur }, LEAVE);
    });
    slots.forEach((slot, i) => {
      if (was.text[i] !== text[i]) arrive(slot.firstElementChild!, { x: 0, ...travel }, WAIT + changed++ * STEP);
    });
    if (unit) glideFrom(unit, was.width - width + shift, 0, true);
  }, [text, value, pace]);

  return (
    <>
      <span className={cn("relative inline-block whitespace-nowrap tabular-nums", className)}>
        <span className="sr-only">{text}</span>
        <span ref={row} aria-hidden data-digits className="relative inline-block">
          {[...text].map((char, i) => (
            <span key={i} className="relative inline-block">
              <span className="inline-block">{char}</span>
            </span>
          ))}
        </span>
      </span>
      {children ? (
        <span ref={tail} className="inline-block">
          {children}
        </span>
      ) : null}
    </>
  );
}
