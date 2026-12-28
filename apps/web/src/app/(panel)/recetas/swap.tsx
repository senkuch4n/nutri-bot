"use client";

import type { ReactNode, Ref } from "react";
import { AnimatePresence, m, useIsPresent, useReducedMotionConfig, type Variants } from "motion/react";
import { cn } from "@/lib/utils";
import { swapVariants, type From } from "./recipes-motion";

/** Lo que decide el movimiento. Va por `custom`: la que se va también se entera del lado nuevo. */
interface Way {
  from: From;
  reduced: boolean;
}
const variants: Variants = {
  enter: ({ from, reduced }: Way) => swapVariants(from, reduced).enter,
  center: ({ from, reduced }: Way) => swapVariants(from, reduced).center,
  exit: ({ from, reduced }: Way) => swapVariants(from, reduced).exit,
};

/**
 * Cambia un contenido por otro en el mismo lugar, sin mover lo de alrededor. Los dos comparten la celda mientras dura; si se
 * vuelve al anterior a mitad de camino, retoma desde lo que se ve.
 */
export function Swap({
  id,
  from = [0, 0],
  className,
  itemClassName,
  children,
}: {
  /** Qué se está mostrando; null, nada. */
  id: string | null;
  from?: From;
  className?: string;
  itemClassName?: string;
  children: ReactNode;
}) {
  const way: Way = { from, reduced: useReducedMotionConfig() ?? false };
  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)]", className)}>
      <AnimatePresence initial={false} custom={way}>
        {id === null ? null : (
          <Item key={id} way={way} className={itemClassName}>
            {children}
          </Item>
        )}
      </AnimatePresence>
    </div>
  );
}

function Item({ ref, way, className, children }: { ref?: Ref<HTMLDivElement>; way: Way; className?: string; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <m.div
      ref={ref}
      custom={way}
      variants={variants}
      initial="enter"
      animate="center"
      exit="exit"
      inert={!present}
      className={cn("min-w-0 [grid-area:1/1]", className)}
    >
      {children}
    </m.div>
  );
}
