"use client";

import { memo, useLayoutEffect, useRef, type KeyboardEvent, type Ref, type RefObject } from "react";
import { AnimatePresence, animateSingleValue, m, useMotionValue, useReducedMotionConfig } from "motion/react";
import { PLAN_IMPORT_TEXT, PLAN_SHAPE_TEXT, formatPlanKcal, planKcalUnit, type PlanKind } from "@nutri-bot/core";
import { cn } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import { foundIn, menuAbout, type MenuView } from "./menu-view";

export const rowId = (id: string) => `menu-${id}`;

/** De qué son las kcal de cada grupo. */
const UNITS: Record<PlanKind, string | null> = { DAY: "kcal por día", WEEK: "promedio por día", UNFINISHED: null };

/** Lo que entra o se va al buscar cambia de foco, como todo en esta pantalla; con movimiento reducido, solo se funde. */
const FOCUSED = { opacity: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } };
const UNFOCUSED = { opacity: 0, filter: "blur(4px)" };
const SEEN = { opacity: 1 };
const UNSEEN = { opacity: 0 };
const TRANSITION = { ...springs.standard, opacity: fades.fast, filter: fades.scrim };
const GONE = { duration: 0.14 };

function useFocusChange() {
  const reduced = useReducedMotionConfig();
  const [on, off] = reduced ? [SEEN, UNSEEN] : [FOCUSED, UNFOCUSED];
  return { initial: off, animate: on, exit: { ...off, transition: GONE }, transition: TRANSITION };
}

interface Group {
  kind: PlanKind;
  title: string;
  plans: MenuView[];
}

/**
 * Los menús, por grupo. Es una sola parada del teclado (`listbox`): las flechas eligen. `query` solo dice dónde está lo que se buscó;
 * `groups` ya viene filtrado, y cada renglón viaja desde donde se lo ve hasta su nuevo lugar.
 */
export function MenuList({ groups, query, current, onPick, onKeyDown, listRef }: {
  groups: readonly Group[];
  query: string;
  current: string;
  onPick: (id: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  listRef: RefObject<HTMLDivElement | null>;
}) {
  const change = useFocusChange();
  const isShown = groups.some((group) => group.plans.some(({ id }) => id === current));
  const glide = useGlide(listRef, isShown ? current : null, groups);

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Menús"
      aria-activedescendant={isShown ? rowId(current) : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="group/list relative isolate px-1 pb-3 outline-none md:px-2.5"
    >
      <span
        ref={glide}
        aria-hidden
        className="absolute inset-x-2.5 top-0 -z-10 rounded-[0.875rem] bg-[var(--brand-soft)] opacity-0 transition-opacity duration-150 max-md:hidden forced-colors:border"
      />
      <AnimatePresence initial={false} mode="popLayout">
        {groups.map(({ kind, title, plans }) => (
          <m.section key={kind} role="group" aria-labelledby={`menus-${kind}`} {...change}>
            <m.p
              layout="position"
              layoutDependency={query}
              transition={springs.standard}
              id={`menus-${kind}`}
              className="flex items-baseline justify-between px-3 pb-1 pt-3.5 text-footnote text-muted-foreground"
            >
              <span className="font-semibold">{title}</span>
              <span>{UNITS[kind]}</span>
            </m.p>
            <AnimatePresence initial={false} mode="popLayout">
              {plans.map((menu) => (
                <MenuRow key={menu.id} menu={menu} query={query} selected={menu.id === current} onPick={onPick} />
              ))}
            </AnimatePresence>
          </m.section>
        ))}
      </AnimatePresence>
    </div>
  );
}

const MenuRow = memo(function MenuRow({ ref, menu, query, selected, onPick }: {
  ref?: Ref<HTMLDivElement>;
  menu: MenuView;
  query: string;
  selected: boolean;
  onPick: (id: string) => void;
}) {
  const { id, title, draft, shape } = menu;
  const change = useFocusChange();
  const where = foundIn(menu, query);
  return (
    <m.div ref={ref} role="presentation" layout="position" layoutDependency={query} {...change}>
      <div
        id={rowId(id)}
        role="option"
        aria-selected={selected}
        onClick={() => onPick(id)}
        className={cn(
          "group/row press-sm relative grid cursor-default select-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-[0.875rem] px-3 py-2.5 max-md:pressed:bg-overlay-pressed md:py-[0.4375rem]",
          selected
            ? "md:group-focus-visible/list:outline md:group-focus-visible/list:outline-2 md:group-focus-visible/list:-outline-offset-2 md:group-focus-visible/list:outline-ring"
            : "md:hover:bg-overlay-hover md:pressed:bg-overlay-pressed",
        )}
      >
        <span className="min-w-0">
          <span className="block text-body font-medium leading-5 [overflow-wrap:anywhere]">{title}</span>
          <span className={cn("block text-subheadline text-muted-foreground", selected && "md:text-muted-foreground-vibrant")}>
            {where ?? (
              <>
                {draft ? <span className={cn("font-medium text-warning", selected && "md:text-inherit")}>{PLAN_IMPORT_TEXT.draftChip} </span> : null}
                {menuAbout(menu)}
              </>
            )}
          </span>
        </span>
        {shape.kcal !== null ? (
          <span className="text-right text-body-lg font-medium leading-[1.375rem] tabular-nums">
            {formatPlanKcal(shape.kcal)}
            <span className="sr-only"> {planKcalUnit(shape)}</span>
          </span>
        ) : shape.missing === "QUANTITIES" ? (
          <span className="text-subheadline text-muted-foreground">{PLAN_SHAPE_TEXT.missing.QUANTITIES}</span>
        ) : null}
      </div>
    </m.div>
  );
});

/** Un solo fondo que viaja hasta la fila elegida; `null` si no se ve (la que sale al buscar sigue un rato en el DOM). Con una flecha apretada el resorte cambia de destino y no pierde la velocidad. */
function useGlide(list: RefObject<HTMLElement | null>, current: string | null, groups: readonly Group[]) {
  const ref = useRef<HTMLSpanElement>(null);
  const y = useMotionValue(0);
  /** Dónde va; null si no se ve. */
  const target = useRef<number | null>(null);
  const listed = useRef(groups);
  const reduced = useReducedMotionConfig();

  useLayoutEffect(
    () =>
      y.on("change", (top) => {
        if (ref.current) ref.current.style.transform = `translateY(${top}px)`;
      }),
    [y],
  );
  useLayoutEffect(() => {
    const [root, el] = [list.current, ref.current];
    if (!root || !el) return;
    // Si se movieron las filas, va con ellas; si cambió la elegida, un poco más rápido.
    const spring = listed.current === groups ? springs.quick : springs.standard;
    listed.current = groups;
    const place = (move: boolean) => {
      const row = current === null ? null : document.getElementById(rowId(current));
      el.style.opacity = row ? "1" : "0";
      const top = row ? offsetIn(row, root) : null;
      const before = target.current;
      target.current = top;
      if (!row || top === null) return;
      el.style.height = `${row.offsetHeight}px`;
      if (top === before) return;
      // La primera vez, o si reaparece, nace en su lugar.
      if (move && before !== null && !reduced) animateSingleValue(y, top, spring);
      else y.jump(top);
    };
    place(true);
    // Otro ancho, o la tipografía que llega, cambian los renglones de los nombres largos.
    const observer = new ResizeObserver(() => place(false));
    observer.observe(root);
    return () => observer.disconnect();
  }, [list, current, groups, reduced, y]);
  return ref;
}

/** El lugar de un elemento en la lista, sin contar por dónde va si se está moviendo. */
function offsetIn(el: HTMLElement, root: HTMLElement): number {
  let top = 0;
  for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
  return top;
}
