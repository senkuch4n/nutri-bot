"use client";

import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { AnimatePresence, animateSingleValue, m, useIsPresent, useMotionValue, useReducedMotionConfig } from "motion/react";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

// Las dos parten del mismo reposo: el servidor no sabe si hay movimiento reducido y el HTML tiene que coincidir.
const rest = { x: "0%", opacity: 1 };
const push = {
  enter: (side: number) => ({ ...rest, x: `${side * 100}%` }),
  center: rest,
  leave: (side: number) => ({ ...rest, x: `${side * -100}%` }),
};
const fade = { enter: { ...rest, opacity: 0 }, center: rest, leave: { ...rest, opacity: 0 } };

/** Una página apenas más corta que la anterior (hasta un par de filas) conserva el alto: el paginador queda bajo el dedo. */
const SLACK = 160;

interface Place {
  group: string;
  page: number;
  scope: string;
}
export interface PageView extends Place {
  key: string;
  /** De qué lado entra la página: 1 derecha, -1 izquierda. */
  side: 1 | -1;
  /** Otra página del mismo grupo. */
  turned: boolean;
}

const keyOf = ({ group, page, scope }: Place) => `${scope}|${group}|${page}`;

/** Cómo se llega a `next`: con otra clave se desliza; con la misma, cambia el contenido en su lugar. */
export function nextPageView(view: PageView, next: Place): PageView {
  if (view.scope !== next.scope) return { ...view, ...next, turned: false };
  const sameGroup = view.group === next.group;
  const forward = sameGroup ? next.page > view.page : next.group > view.group;
  return { ...next, key: keyOf(next), side: forward ? 1 : -1, turned: sameGroup };
}

export function nextPageHeight(now: number | "auto", content: number, turning: boolean): number {
  return turning && now !== "auto" && content < now && now - content <= SLACK ? now : content;
}

/**
 * Páginas de una lista, como en iOS: la nueva entra del lado hacia el que se avanza y empuja a la otra. El alto
 * acompaña con el mismo resorte, así nada de lo de abajo (ni el scroll) pega un salto. Volver a mitad de camino
 * retoma la página desde donde está. Con movimiento reducido queda el fundido.
 *
 * Recorta en su borde: `className` lo lleva hasta el del panel (margen negativo) y `pageClassName` devuelve ese margen
 * como relleno, que además separa una página de la otra mientras pasan.
 */
export function PageSlide({
  at,
  scope = "",
  className,
  pageClassName,
  children,
}: {
  /** Dónde está la lista, de lo más general a lo más fino: [mes, página]. */
  at: readonly [string, number];
  /** Si cambia (la búsqueda), es otro contenido y no otra página: no se desliza. */
  scope?: string;
  className?: string;
  pageClassName?: string;
  children: ReactNode;
}) {
  const [group, page] = at;
  const [view, setView] = useState<PageView>(() => ({ group, page, scope, key: keyOf({ group, page, scope }), side: 1, turned: false }));
  if (view.group !== group || view.page !== page || view.scope !== scope) setView(nextPageView(view, { group, page, scope }));

  const content = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotionConfig();
  // El alto se escribe a mano en un div común: un `m.div` vuelve a su valor inicial (`auto`) cuando Motion termina de
  // cargar, y si ya se había medido queda ahí, sin transición.
  const box = useRef<HTMLDivElement>(null);
  const height = useMotionValue(0);
  const target = useRef<number | "auto">("auto");
  useLayoutEffect(
    () =>
      height.on("change", (px) => {
        if (box.current) box.current.style.height = `${px}px`;
      }),
    [height],
  );
  useLayoutEffect(() => {
    const el = content.current;
    if (!el) return;
    // La primera medida es la de la página que entra; las que siguen, cambios adentro de ella.
    let entering = view.turned;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const turning = entering;
      entering = false;
      const before = target.current;
      const next = nextPageHeight(before, entry.contentRect.height, turning);
      if (next === before) return;
      target.current = next;
      if (before === "auto" || reduced) height.jump(next);
      else animateSingleValue(height, next, springs.standard);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [view, reduced, height]);

  return (
    <div ref={box} className={cn("overflow-clip", className)}>
      <div ref={content} className="relative flow-root">
        <AnimatePresence initial={false} mode="popLayout" custom={view.side}>
          <Pane key={view.key} side={view.side} className={pageClassName}>
            {children}
          </Pane>
        </AnimatePresence>
      </div>
    </div>
  );
}

function Pane({ ref, side, className, children }: { ref?: Ref<HTMLDivElement>; side: number; className?: string; children: ReactNode }) {
  // La que se va ya no recibe toques ni foco.
  const present = useIsPresent();
  const reduced = useReducedMotionConfig();
  return (
    <m.div
      ref={ref}
      custom={side}
      variants={reduced ? fade : push}
      initial="enter"
      animate="center"
      exit="leave"
      transition={springs.standard}
      inert={!present}
      className={className}
    >
      {children}
    </m.div>
  );
}

/** Algo que aparece o desaparece entre otras cosas: abre y cierra su lugar. Va dentro de `AnimatePresence`. Recorta en su
 *  borde: lo que reciba foco abajo de todo necesita 4 px de aire para su contorno. */
export function Reveal({ as = "div", className, children }: { as?: "div" | "li"; className?: string; children: ReactNode }) {
  const Box = m[as];
  return (
    <Box
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      transition={springs.standard}
      className={cn("overflow-clip", className)}
    >
      {children}
    </Box>
  );
}
