"use client";

import { useImperativeHandle, useRef, type ReactNode, type Ref } from "react";
import { EdgeBlur, EdgeFoot, useEdgeBlur } from "@/components/edge-blur";
import { cn } from "@/components/ui";

/** La columna que se lee y también la que se edita: el mismo lugar para el nombre, las kcal y las comidas. */
export const MENU_COLUMN = "menu-column px-4 pb-10 pt-2 md:px-6 md:pb-12 md:pt-4 min-[1200px]:px-10";

export interface MenuPaneHandle {
  scroller: HTMLDivElement | null;
  bar: HTMLDivElement | null;
  /** Vuelve a medir qué pasa por debajo de la barra. */
  measure: () => void;
}

/** El menú con su barra encima, que muestra su nombre cuando el título ya pasó por debajo. */
export function MenuPane({ ref, title, titleId = "menu-title", before, actions, children }: {
  ref?: Ref<MenuPaneHandle>;
  /** Lo que dice la barra. Repite el título, que ya se leyó: es para la vista. */
  title: ReactNode;
  /** El id del título grande, que nombra a la región. */
  titleId?: string;
  before?: ReactNode;
  /** Van a la derecha, y el nombre les cede el ancho. */
  actions: ReactNode;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const measure = useEdgeBlur(scroller, bar, foot);
  useImperativeHandle(ref, () => ({ scroller: scroller.current, bar: bar.current, measure }), [measure]);
  return (
    <>
      <div
        ref={scroller}
        data-scroller
        tabIndex={0}
        role="region"
        aria-labelledby={titleId}
        className={cn(
          "h-full overflow-y-auto overscroll-contain pt-[var(--bar)] outline-none [scroll-padding-block:var(--bar)_3rem]",
          "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:rounded-r-[1.75rem]",
        )}
      >
        {children}
      </div>
      <EdgeFoot ref={foot} />
      <div
        ref={bar}
        className="pointer-events-none absolute left-0 right-[var(--scrollbar,0px)] top-0 z-[2] flex h-[var(--bar)] items-center gap-2 px-2 md:px-4 min-[1200px]:px-6 [&>:is(a,button)]:pointer-events-auto"
      >
        <EdgeBlur />
        {before}
        <p aria-hidden data-bar-title className="menu-bar-title mr-auto min-w-0 truncate text-headline">{title}</p>
        {actions}
      </div>
    </>
  );
}
