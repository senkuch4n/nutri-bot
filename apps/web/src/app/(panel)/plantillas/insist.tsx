"use client";

import { useEffect, useReducer } from "react";

const EVERY_MS = 120;
/** Más que esto ya no es una espera: el servidor no contestó. */
const LIMIT_MS = 15_000;

/**
 * Mientras se espera a Next (`active`), actualiza algo mínimo cada tanto. React (el de Next 15.5) a veces deja suspendida la transición con
 * lo que ya llegó y nadie la despierta hasta la próxima actualización: «Editar» o «Listo» quedaban sin hacer nada. Esto es esa actualización.
 */
export function Insist({ active }: { active: boolean }) {
  const [, insist] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!active) return;
    const every = setInterval(insist, EVERY_MS);
    const limit = setTimeout(() => clearInterval(every), LIMIT_MS);
    return () => {
      clearInterval(every);
      clearTimeout(limit);
    };
  }, [active]);
  return null;
}
