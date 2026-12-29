"use client";

import { useReducedMotionConfig, type TargetAndTransition, type Transition } from "motion/react";
import { springs } from "@/lib/motion";

/**
 * Se abre y se cierra con un resorte en el alto mientras toma o pierde el foco: lo de abajo se corre con él, y a mitad de camino se da
 * vuelta desde donde está. Abierto no queda ningún estilo que recorte lo de adentro (una lista que se despliega). Con movimiento reducido,
 * solo se funde.
 */
export function useOpenHeight(): { shut: TargetAndTransition; open: TargetAndTransition; transition: Transition } {
  const reduced = useReducedMotionConfig();
  if (reduced) {
    return {
      shut: { height: 0, opacity: 0, overflow: "clip" },
      open: { height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } },
      transition: { height: { duration: 0 }, opacity: { duration: 0.15 } },
    };
  }
  return {
    shut: { height: 0, opacity: 0, filter: "blur(4px)", overflow: "clip" },
    open: { height: "auto", opacity: 1, filter: "blur(0px)", transitionEnd: { overflow: "visible", filter: "none" } },
    transition: { ...springs.quick, opacity: { duration: 0.18 }, filter: { duration: 0.22 } },
  };
}
