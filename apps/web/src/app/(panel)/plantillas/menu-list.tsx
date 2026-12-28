"use client";

import { memo, type CSSProperties, type KeyboardEvent, type Ref, type RefObject } from "react";
import { AnimatePresence, m, useReducedMotionConfig } from "motion/react";
import { PLAN_IMPORT_TEXT, PLAN_SHAPE_TEXT, formatPlanKcal, planKcalUnit, type PlanKind } from "@nutri-bot/core";
import { RowGlide } from "@/components/row-glide";
import { cn } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import { foundIn, listTitle, menuAbout, type MenuView } from "./menu-view";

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
  let place = 0;

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Menús"
      aria-activedescendant={isShown ? rowId(current) : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="group/list relative isolate px-1 pb-6 pt-1 outline-none md:px-3"
    >
      <RowGlide row={isShown ? rowId(current) : null} order={groups} />
      <AnimatePresence initial={false} mode="popLayout">
        {groups.map(({ kind, title, plans }) => (
          <m.section key={kind} role="group" aria-labelledby={`menus-${kind}`} {...change}>
            <m.p
              layout="position"
              layoutDependency={query}
              transition={springs.standard}
              id={`menus-${kind}`}
              className="flex items-baseline justify-between px-3 pb-1 pt-4 text-subheadline text-muted-foreground md:px-4"
            >
              <span>{title}</span>
              <span>{UNITS[kind]}</span>
            </m.p>
            <AnimatePresence initial={false} mode="popLayout">
              {plans.map((menu) => (
                <MenuRow key={menu.id} menu={menu} query={query} selected={menu.id === current} place={place++} onPick={onPick} />
              ))}
            </AnimatePresence>
          </m.section>
        ))}
      </AnimatePresence>
    </div>
  );
}

const MenuRow = memo(function MenuRow({ ref, menu, query, selected, place, onPick }: {
  ref?: Ref<HTMLDivElement>;
  menu: MenuView;
  query: string;
  selected: boolean;
  /** Lugar en la lista: al entrar, las filas llegan una detrás de otra. */
  place: number;
  onPick: (id: string) => void;
}) {
  const { id, draft, shape } = menu;
  const change = useFocusChange();
  const where = foundIn(menu, query);
  const about = where ?? menuAbout(menu);
  return (
    <m.div ref={ref} role="presentation" layout="position" layoutDependency={query} {...change}>
      <div
        id={rowId(id)}
        role="option"
        aria-selected={selected}
        onClick={() => onPick(id)}
        style={{ "--i": place } as CSSProperties}
        className={cn(
          "menu-row press-sm relative grid cursor-default select-none grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 rounded-2xl px-3 py-3 max-md:pressed:bg-overlay-pressed md:px-4 md:py-2.5",
          selected
            ? "md:group-focus-visible/list:outline md:group-focus-visible/list:outline-2 md:group-focus-visible/list:-outline-offset-2 md:group-focus-visible/list:outline-ring"
            : "md:hover:bg-overlay-hover md:pressed:bg-overlay-pressed",
        )}
      >
        <span className="min-w-0">
          <span className="block text-balance text-body font-medium [overflow-wrap:anywhere]">{listTitle(menu)}</span>
          {about || draft ? (
            <span className={cn("block text-subheadline text-muted-foreground", selected && "md:text-foreground/80")}>
              {about || <span className={cn("text-warning", selected && "md:text-inherit")}>{PLAN_IMPORT_TEXT.draftChip}</span>}
            </span>
          ) : null}
        </span>
        {shape.kcal !== null ? (
          <span className={cn("text-right text-subheadline tabular-nums transition-colors duration-200", selected ? "text-muted-foreground md:font-medium md:text-foreground" : "text-muted-foreground")}>
            {formatPlanKcal(shape.kcal)}
            <span className="sr-only"> {planKcalUnit(shape)}</span>
          </span>
        ) : shape.missing === "QUANTITIES" ? (
          <span className={cn("text-subheadline text-muted-foreground", selected && "md:text-foreground/80")}>{PLAN_SHAPE_TEXT.missing.QUANTITIES}</span>
        ) : null}
      </div>
    </m.div>
  );
});
