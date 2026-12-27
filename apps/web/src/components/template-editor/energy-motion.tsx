"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import {
  AnimatePresence, animateSingleValue, m, useIsPresent, useMotionValue, useReducedMotionConfig, type MotionValue, type Variants,
} from "motion/react";
import type { EnergyShares } from "@nutri-bot/core";
import { AnimatedNumber } from "@/components/animated-number";
import { ALCOHOL, MACROS } from "@/components/plan-shape/plan-columns";
import { cn } from "@/components/ui";
import { springs } from "@/lib/motion";

// Las piezas que se mueven en la plantilla abierta. Todo va con los resortes de lib/motion.ts, desde lo que se ve y con la velocidad
// que trae: un cambio a mitad de camino lo redirige, no lo reinicia.

/** Lo que tarda cada columna en salir después de la anterior, en segundos. */
export const COLUMN_STEP = 0.02;
const ROW_STEP = 0.015;
/** Desde este renglón, los que siguen llegan juntos: una comida larga no tarda más. */
const LAST_ROW = 8;
export const rowDelay = (index: number) => Math.min(index, LAST_ROW) * ROW_STEP;

/** Un valor que va hasta `target` con un resorte. Al aparecer sale de `from`, después de `delay`, y un poco más rápido: la entrada entera no pasa de 600 ms. */
export function useSpringTo(target: number, { from = target, delay = 0 }: { from?: number; delay?: number } = {}): MotionValue<number> {
  const reduced = useReducedMotionConfig();
  const value = useMotionValue(from);
  const entering = useRef(true);
  useLayoutEffect(() => {
    if (reduced) value.jump(target);
    else animateSingleValue(value, target, entering.current ? { ...springs.modal, delay } : springs.standard);
    entering.current = false;
    // `reduced` y `delay` solo dicen cómo se llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, value]);
  useEffect(
    () => () => {
      value.stop();
      entering.current = true;
    },
    [value],
  );
  return value;
}

type Axis = "up" | "right";
/** Una capa mide siempre todo el riel y se corre: así crece sin deformar sus esquinas y sin volver a calcular la página. */
const shift: Record<Axis, (amount: number, least: string) => string> = {
  up: (amount, least) => `translateY(min(100% - ${least}, ${((1 - amount) * 100).toFixed(3)}%))`,
  right: (amount, least) => `translateX(max(${least} - 100%, ${((amount - 1) * 100).toFixed(3)}%))`,
};

/**
 * Muestra `amount` (0 a 1) del riel. `least`: lo mínimo que se ve. Lo escribe en el DOM y no con `m`: las features de Motion llegan
 * después de la página, y hasta entonces un estilo atado a un valor no se actualiza (las columnas quedarían vacías).
 */
export function useShift(amount: MotionValue<number>, axis: Axis, least = "0px") {
  const ref = useRef<HTMLSpanElement>(null);
  const [first] = useState(() => shift[axis](amount.get(), least));
  useLayoutEffect(() => {
    const write = (n: number) => {
      if (ref.current) ref.current.style.transform = shift[axis](n, least);
    };
    write(amount.get());
    return amount.on("change", write);
  }, [amount, axis, least]);
  return { ref, style: { transform: first } };
}

function Layer({ amount, axis, color, least, delay }: { amount: number; axis: Axis; color: string; least?: string; delay: number }) {
  const { ref, style } = useShift(useSpringTo(amount, { from: 0, delay }), axis, least);
  return (
    <span
      ref={ref}
      className={cn("absolute inset-0 [forced-color-adjust:none]", axis === "up" ? "rounded-t-[var(--r)]" : "rounded-r-full")}
      style={{ ...style, background: color }}
    />
  );
}

const [PROTEIN, CARBS, FAT] = MACROS;

/**
 * La energía de una comida o de un alimento, dentro de su riel: `amount` (0 a 1) es cuánto lo llena. Todas las capas van con el mismo
 * resorte, así los verdes se mueven como un solo cuerpo.
 */
export function EnergyLayers({ amount, shares, axis, delay = 0 }: { amount: number; shares: EnergyShares | null; axis: Axis; delay?: number }) {
  if (amount <= 0) return null;
  const layer = { axis, delay };
  if (!shares) return <Layer {...layer} amount={amount} color={ALCOHOL} least="0.375rem" />;
  const { protein, carbs, alcohol } = shares;
  return (
    <>
      <Layer key="all" {...layer} amount={amount} color={alcohol ? ALCOHOL : FAT.color} least="0.375rem" />
      {alcohol ? <Layer key="fat" {...layer} amount={amount * (1 - alcohol)} color={FAT.color} /> : null}
      <Layer key="carbs" {...layer} amount={amount * (protein + carbs)} color={CARBS.color} />
      <Layer key="protein" {...layer} amount={amount * protein} color={PROTEIN.color} />
    </>
  );
}

/** Una columna acostada: qué parte de la comida es un alimento, y de qué macros. */
export function EnergyBar({ amount, shares, delay, className }: { amount: number; shares: EnergyShares | null; delay?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative block h-3 overflow-hidden rounded-full bg-[oklch(0.48_0.11_var(--brand-hue)/0.08)] more-contrast:outline more-contrast:outline-1 more-contrast:outline-input forced-colors:border",
        className,
      )}
    >
      <EnergyLayers amount={amount} shares={shares} axis="right" delay={delay} />
    </span>
  );
}

/** Número entero que rueda cada vez que cambia. */
export function RollingNumber({ value }: { value: number }) {
  return <AnimatedNumber value={value} of={String(value)} digits={0} />;
}

const never = () => () => {};

/** Como RollingNumber, y al aparecer sube desde 0. En una página que ya venía escrita del servidor queda como está. */
export function EnteringNumber({ value }: { value: number }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  const [waiting, setWaiting] = useState(inBrowser);
  useLayoutEffect(() => setWaiting(false), []);
  return <RollingNumber value={waiting ? 0 : value} />;
}

/** De qué lado llega lo nuevo: -1 izquierda, 1 derecha, 0 en su lugar. */
export type Side = -1 | 0 | 1;
interface Way {
  from: Side;
  /** Lo está llevando la mano: cambia en el acto. Con un fundido, arrastrar rápido dejaría el lugar vacío. */
  live: boolean;
  reduced: boolean;
}
const TRAVEL = 28;
export const swapVariants = {
  enter: ({ from, live, reduced }: Way) => (live ? { opacity: 1, x: 0 } : { opacity: 0, x: reduced ? 0 : from * TRAVEL }),
  center: { opacity: 1, x: 0, transition: { ...springs.quick, opacity: { duration: 0.16, delay: 0.05 } } },
  exit: ({ from, live, reduced }: Way) => ({
    opacity: 0,
    x: reduced || live ? 0 : from * -TRAVEL * 0.6,
    transition: live ? { duration: 0 } : { duration: 0.1, ease: "easeOut" as const },
  }),
} satisfies Variants;

/**
 * Cambia un contenido por otro en el mismo lugar: lo nuevo llega del lado hacia el que se fue y lo anterior sale por el contrario.
 * Volver al anterior a mitad de camino lo retoma desde donde se ve.
 */
export function Swap({ id, from, live, children }: { id: string; from: Side; live: boolean; children: ReactNode }) {
  const way: Way = { from, live, reduced: useReducedMotionConfig() ?? false };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start">
      <AnimatePresence initial={false} custom={way}>
        <SwapItem key={id} way={way}>
          {children}
        </SwapItem>
      </AnimatePresence>
    </div>
  );
}

function SwapItem({ ref, way, children }: { ref?: Ref<HTMLDivElement>; way: Way; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <m.div
      ref={ref}
      custom={way}
      variants={swapVariants}
      initial="enter"
      animate="center"
      exit="exit"
      inert={!present}
      className="min-w-0 [grid-area:1/1]"
    >
      {children}
    </m.div>
  );
}

/** Se abre y se cierra con un resorte en el alto: lo de abajo se corre con él, y a mitad de camino se da vuelta desde donde está. */
export function useOpenHeight() {
  const reduced = useReducedMotionConfig();
  return {
    shut: { height: 0, opacity: 0 },
    open: { height: "auto", opacity: 1 },
    transition: reduced ? { height: { duration: 0 }, opacity: { duration: 0.15 } } : { ...springs.quick, opacity: { duration: 0.15 } },
  };
}
