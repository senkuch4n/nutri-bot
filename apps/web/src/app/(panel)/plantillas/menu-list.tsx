"use client";

import { memo, useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type Ref, type RefObject } from "react";
import { AnimatePresence, m, useReducedMotionConfig, useSpring } from "motion/react";
import { PLAN_IMPORT_TEXT, PLAN_SHAPE_TEXT, formatPlanKcal, planKcalUnit, type PlanKind } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { LEAD, TRAIL, glideBox } from "@/components/selection-glide";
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
      <MenuGlide active={isShown ? current : null} groups={groups} />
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

/**
 * La nube de marca, una sola, detrás de la fila elegida: viaja hasta ella como una gota, igual que en Mensajes (selection-glide.tsx).
 * No es ese componente porque acá las filas están adentro de su grupo y se mueven al buscar. `active` es null si la elegida no se ve
 * (la que sale al buscar sigue un rato en el DOM).
 */
function MenuGlide({ active, groups }: { active: string | null; groups: readonly Group[] }) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionConfig();
  const [row, setRow] = useState<HTMLElement | null>(null);
  const lead = useSpring(0, LEAD);
  const trail = useSpring(0, TRAIL);
  const size = useRef(0);
  /** Dónde va; null si no se ve. */
  const target = useRef<number | null>(null);

  // Directo en el DOM: al cargar, la fila se mide antes de que Motion esté escuchando, y ese primer lugar se perdía.
  const draw = useCallback(() => {
    if (!ref.current) return;
    const { top, height, stretch } = glideBox(lead.get(), trail.get(), size.current);
    ref.current.style.height = `${height}px`;
    ref.current.style.transform = `translateY(${top}px) scaleX(${1 - stretch * 0.035})`;
  }, [lead, trail]);
  useLayoutEffect(() => {
    const stops = [lead.on("change", draw), trail.on("change", draw)];
    return () => stops.forEach((stop) => stop());
  }, [lead, trail, draw]);

  useLayoutEffect(() => {
    // La lista se busca desde acá: su propia ref se completa después de este efecto.
    const root = ref.current?.parentElement;
    if (!root) return;
    const place = (move: boolean) => {
      const el = active === null ? null : document.getElementById(rowId(active));
      setRow(el);
      const top = el ? offsetIn(el, root) : null;
      const before = target.current;
      target.current = top;
      if (!el || top === null) return;
      size.current = el.offsetHeight;
      if (top === before) return draw();
      // La primera vez, o si reaparece, nace en su lugar.
      const how = move && before !== null && !reduced ? "set" : "jump";
      lead[how](top);
      trail[how](top);
      draw();
    };
    place(true);
    // Otro ancho, o la tipografía que llega, cambian los renglones de los nombres largos.
    const observer = new ResizeObserver(() => place(false));
    observer.observe(root);
    return () => observer.disconnect();
  }, [active, groups, reduced, lead, trail, draw]);

  return (
    <span
      ref={ref}
      aria-hidden
      data-menu-glide
      className={cn("pointer-events-none absolute inset-x-3 top-0 -z-10 transition-opacity duration-200 max-md:hidden", !row && "opacity-0")}
    >
      {/* La fila es más baja que en Mensajes: con la nube entera, su centro queda cortado en el borde y parece una mancha. */}
      <BrandSurface
        as="span"
        track={row}
        className="block size-full rounded-2xl more-contrast:border more-contrast:border-input forced-colors:border [&>.brand-cloud]:opacity-75"
      />
    </span>
  );
}

/** El lugar de un elemento en la lista, sin contar por dónde va si se está moviendo. */
function offsetIn(el: HTMLElement, root: HTMLElement): number {
  let top = 0;
  for (let node: HTMLElement | null = el; node && node !== root; node = node.offsetParent as HTMLElement | null) top += node.offsetTop;
  return top;
}
