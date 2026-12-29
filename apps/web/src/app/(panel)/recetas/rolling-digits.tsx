"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, m, useReducedMotionConfig, type Variants } from "motion/react";
import { springs } from "@/lib/motion";

/** Cada carácter con su lugar contado desde la coma: las unidades siguen siendo las unidades aunque el número gane una cifra o un decimal. */
export function digitSlots(text: string): { place: number; char: string }[] {
  const comma = text.indexOf(",");
  const units = (comma < 0 ? text.length : comma) - 1;
  return [...text].map((char, i) => ({ place: units - i, char }));
}

const roll: Variants = {
  enter: (way: number) => ({ opacity: 0, y: `${way * 40}%` }),
  center: { opacity: 1, y: 0, transition: { ...springs.quick, opacity: { duration: 0.14, delay: 0.03 } } },
  exit: (way: number) => ({ opacity: 0, y: `${way * -40}%`, transition: { duration: 0.09, ease: "easeOut" } }),
};

/** Número que cambia cifra por cifra, hacia donde va: sube desde abajo si crece y baja desde arriba si se achica. */
export function RollingDigits({ text, way }: { text: string; way: 1 | -1 }) {
  // Al dibujarse está quieto; después, una cifra que se suma también entra rodando.
  const [settled, setSettled] = useState(false);
  useEffect(() => setSettled(true), []);
  const custom = useReducedMotionConfig() ? 0 : way;
  return (
    <span className="relative inline-block">
      <span aria-hidden className="absolute inset-y-0 left-0 inline-flex select-none">
        {digitSlots(text).map(({ place, char }) => (
          <span key={place} className="inline-grid justify-items-center">
            <AnimatePresence initial={settled} custom={custom}>
              <m.span key={char} custom={custom} variants={roll} initial="enter" animate="center" exit="exit" className="whitespace-pre [grid-area:1/1]">
                {char}
              </m.span>
            </AnimatePresence>
          </span>
        ))}
      </span>
      {/* El número de verdad: es el que se lee y el que se copia. Va último, pegado a su unidad: al copiar quedan en el mismo renglón. */}
      <span className="text-transparent">{text}</span>
    </span>
  );
}
