"use client";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { findFoods, foodSearchText, foodSections, foodShelves, type FoodSortKey } from "@nutri-bot/core";
import { EdgeBlur, EdgeFoot, useEdgeBlur } from "@/components/edge-blur";
import { SearchPill } from "@/components/search-pill";
import { Button } from "@/components/ui";
import { notify } from "@/lib/notify";
import { useMediaQuery } from "@/lib/use-media-query";
import { useOpenItem } from "@/lib/use-open-item";
import { stepTo } from "../plantillas/library";
import type { MenuPaneHandle } from "../plantillas/menu-pane";
import { SEARCH_LINE } from "../plantillas/search-line";
import { usePush } from "../plantillas/use-push";
import { setFoodActiveAction } from "./actions";
import { choose, confirm, reject, save, type Choices } from "./food-choices";
import { whole, type FoodItem, type FoodRow } from "./food-item";
import { FoodList, rowId } from "./food-list";
import { FoodReader } from "./food-reader";
import { useTyping } from "./foods-typing";
import { usePortion } from "./portion-control";
import "../plantillas/templates.css";
import "./alimentos.css";

const SORTS: Record<FoodSortKey, { label: string; unit: string }> = {
  name: { label: "nombre", unit: "kcal cada 100 g" },
  kcalPer100: { label: "calorías", unit: "kcal cada 100 g" },
  proteinPer100: { label: "proteínas", unit: "g cada 100 g" },
  carbsPer100: { label: "carbohidratos", unit: "g cada 100 g" },
  fatPer100: { label: "grasas", unit: "g cada 100 g" },
  fiberPer100: { label: "fibra", unit: "g cada 100 g" },
};
/** En la fila de estantes, el que no entra entero. */
const SHORT: Record<string, string> = { "Dulces y comidas al paso": "Dulces" };

interface View {
  query: string;
  /** "" = todos. */
  shelf: string;
  sort: FoodSortKey;
  /** Solo los que están fuera de los planes. */
  off: boolean;
}

/**
 * Alimentos: la lista y, al lado, la ficha del elegido (diseño: 09-lista-y-ficha). En el teléfono, uno por vez. Es la misma pantalla que
 * Plantillas, con sus medidas y su movimiento (templates.css, use-push.ts, swap.tsx).
 */
export function FoodsView({ foods }: { foods: readonly FoodRow[] }) {
  // Primero por estante y grupo: es el orden de la lista y dice hacia qué lado se avanza.
  const items = useMemo<FoodItem[]>(
    () => foodShelves(foods.map((f) => ({ ...f, searchText: foodSearchText(f.name) }))).flatMap((s) => s.groups.flatMap((g) => g.foods)),
    [foods],
  );
  const shelves = useMemo(() => foodShelves(items).map((s) => ({ title: s.title, groups: new Set(s.groups.map((g) => g.group)) })), [items]);
  const { isActive, setActive } = useChoices(foods);

  const [view, setView] = useState<View>({ query: "", shelf: "", sort: "name", off: false });
  // Armar una lista larga puede esperar: lo que se escribe va primero.
  const { query, shelf, sort, off } = useDeferredValue(view);
  const offCount = items.reduce((n, f) => n + (isActive(f) ? 0 : 1), 0);
  const onlyOff = off && offCount > 0;
  const { shown, sections } = useMemo(() => {
    const groups = shelves.find((s) => s.title === shelf)?.groups;
    const pool = items.filter((f) => (!groups || groups.has(f.group)) && (!onlyOff || !isActive(f)));
    const found = findFoods(pool, { query, group: "", sort });
    if (sort !== "name") return { shown: found, sections: null };
    // `pool` ya viene por estante; buscando, primero el grupo del mejor resultado.
    const byGroup = foodSections(found, "match");
    return { shown: byGroup.flatMap((s) => s.foods), sections: byGroup };
  }, [items, shelves, query, shelf, sort, onlyOff, isActive]);
  const visible = useMemo(() => shown.map(({ id }) => id), [shown]);

  // ── El abierto ────────────────────────────────────────────────────────────────────────────────────────────────────
  const slim = useMediaQuery("(max-width: 767px)");
  const { open, alreadyMoved, pick, browse, close } = useOpenItem("/alimentos", "alimento");
  const isOpen = open !== null && items.some(({ id }) => id === open);
  // En el teléfono, el que se está yendo sigue siendo el mismo.
  const [last, setLast] = useState(open);
  const current = isOpen ? open : slim && items.some(({ id }) => id === last) ? last! : (items[0]?.id ?? "");
  if (current !== last) setLast(current);
  const index = items.findIndex(({ id }) => id === current);
  const food = items[index];
  /** Abierto desde antes de este cambio: el siguiente se ve pasar. */
  const [settled, setSettled] = useState(isOpen);
  useEffect(() => setSettled(isOpen), [isOpen]);
  const portion = usePortion();

  const sideRef = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const pane = useRef<MenuPaneHandle>(null);
  const layer = useRef<HTMLDivElement>(null);
  const rowsLayer = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const measureEdges = useEdgeBlur(scroller, header, foot);
  // Al buscar cambia cuánto queda por debajo sin que nadie haga scroll.
  useLayoutEffect(measureEdges, [shown, measureEdges]);
  usePush(isOpen, { slim, instant: alreadyMoved, list: sideRef, reader: readerRef });
  useTyping(searchRef);

  // En el teléfono el foco va a lo que quedó adelante.
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (wasOpen.current === isOpen) return;
    wasOpen.current = isOpen;
    if (slim) (isOpen ? readerRef.current?.querySelector<HTMLElement>("[data-scroller]") : listRef.current)?.focus({ preventScroll: true });
  }, [isOpen, slim]);
  // La entrada de las filas es una sola vez (templates.css).
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setIntro(false), 1000);
    return () => clearTimeout(timer);
  }, []);

  /** Trae la fila a la vista, sin que quede debajo del encabezado. */
  const reveal = useCallback((id: string) => {
    const [box, row] = [scroller.current, document.getElementById(rowId(id))];
    if (!box || !row || !header.current) return;
    const { top, bottom } = row.getBoundingClientRect();
    const seen = box.getBoundingClientRect();
    // Arriba queda lugar para el nombre del grupo.
    const above = seen.top + header.current.offsetHeight + 34 - top;
    // Y abajo, para que no quede en el difuminado.
    const below = bottom + 52 - seen.bottom;
    if (above > 0) box.scrollTop -= above;
    else if (below > 0) box.scrollTop += below;
  }, []);
  // Quien llega con un alimento en la dirección lo ve también en la lista.
  useEffect(() => reveal(current), []); // eslint-disable-line react-hooks/exhaustive-deps

  function look(next: Partial<View>) {
    setView((prev) => ({ ...prev, ...next }));
    if (scroller.current) scroller.current.scrollTop = 0;
  }
  // Lo que se empieza a escribir se busca en todos; después se puede elegir uno.
  const search = (value: string) => look({ query: value, ...(view.query ? {} : { shelf: "", off: false }) });

  const onPick = useCallback((id: string) => pick(id, slim), [pick, slim]);
  /** En el teléfono, elegir es abrir: las flechas de un teclado externo solo recorren. */
  function step(id: string) {
    if (slim) setLast(id);
    else browse(id);
    reveal(id);
  }
  function onListKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (slim) onPick(current);
      else readerRef.current?.querySelector<HTMLElement>("[data-scroller]")?.focus({ preventScroll: true });
      return;
    }
    const to = stepTo(visible, current, event.key);
    if (to === null) return;
    event.preventDefault();
    if (to !== current) step(to);
  }
  /** Del buscador a los resultados. */
  function onSearchKey(event: KeyboardEvent<HTMLElement>) {
    if ((event.key !== "ArrowDown" && event.key !== "Enter") || visible.length === 0 || event.target !== searchRef.current) return;
    event.preventDefault();
    if (!visible.includes(current)) step(visible[0]!);
    listRef.current?.focus({ preventScroll: true });
  }
  function onReaderKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (slim) close();
    else listRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className="menus-screen ink-accent" data-open={isOpen} data-intro={intro || undefined}>
      <section ref={sideRef} aria-label="Lista de alimentos" inert={slim && isOpen} className="menus-list min-w-0 md:relative md:border-r md:border-border">
        <div ref={scroller} className="flex h-full flex-col overflow-y-auto overscroll-contain">
          <header ref={header} onKeyDown={onSearchKey} className="sticky top-0 z-[2] shrink-0 px-4 pb-1 pt-3 md:px-7 md:pt-[1.125rem]">
            <EdgeBlur />
            <div className="flex min-h-11 items-center justify-between gap-3 lg:min-h-9">
              <h1 className="text-lg font-semibold">
                Alimentos <span className="ml-1 text-subheadline font-normal tabular-nums text-muted-foreground">{whole.format(shown.length)}</span>
              </h1>
              {offCount > 0 ? (
                <button type="button" aria-pressed={onlyOff} onClick={() => look({ off: !onlyOff, query: "", shelf: "" })} className="food-pick text-subheadline">
                  {onlyOff ? "Ver todos" : `${whole.format(offCount)} fuera de tus planes`}
                </button>
              ) : null}
            </div>
            <SearchPill value={view.query} onChange={search} label="Buscar en todos los alimentos" clearLabel="Borrar la búsqueda" inputRef={searchRef} className={SEARCH_LINE} />
            <div role="group" aria-label="Estante" className="food-shelves">
              {["", ...shelves.map((s) => s.title)].map((title) => (
                <button key={title} type="button" aria-pressed={view.shelf === title} aria-label={SHORT[title] ? title : undefined} onClick={() => look({ shelf: title })} className="food-pick">
                  {title === "" ? "Todos" : (SHORT[title] ?? title)}
                </button>
              ))}
            </div>
            <div className="food-order">
              <label>
                Ordenar por{" "}
                <select value={view.sort} onChange={(e) => look({ sort: e.target.value as FoodSortKey })}>
                  {Object.entries(SORTS).map(([key, { label }]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </label>
              <span>{SORTS[sort].unit}</span>
            </div>
          </header>
          <p role="status" className="sr-only">{query.trim() === "" ? "" : `${whole.format(shown.length)} ${shown.length === 1 ? "alimento" : "alimentos"}`}</p>
          {shown.length > 0 ? (
            <FoodList
              foods={shown}
              sections={sections}
              sort={sort}
              current={current}
              isActive={isActive}
              onPick={onPick}
              onKeyDown={onListKey}
              listRef={listRef}
              scroller={scroller}
              layer={rowsLayer}
            />
          ) : (
            <NoFoods
              query={query}
              onClear={() => {
                look({ query: "", shelf: "", off: false });
                searchRef.current?.focus();
              }}
            />
          )}
        </div>
        <div ref={rowsLayer} className="pointer-events-none absolute inset-0 z-[1] overflow-clip" />
        <EdgeFoot ref={foot} />
      </section>
      <article ref={readerRef} aria-label="Ficha del alimento" onKeyDown={onReaderKey} className="menu-reader relative min-w-0 overflow-clip">
        {food ? (
          <FoodReader
            ref={pane}
            food={food}
            foods={items}
            shelf={shelves.find((s) => s.groups.has(food.group))?.title ?? ""}
            index={index}
            still={slim && !settled}
            active={isActive(food)}
            portion={portion}
            onToggle={setActive}
            onPick={onPick}
            onBack={close}
            layer={layer}
          />
        ) : null}
        <div ref={layer} className="pointer-events-none absolute inset-0 z-[1] overflow-clip" />
      </article>
    </div>
  );
}

function NoFoods({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="animate-fade-in px-4 py-16 text-center text-muted-foreground">
      <p className="text-balance text-headline text-foreground [overflow-wrap:anywhere]">
        {query.trim() ? `No hay alimentos con «${query.trim()}»` : "No hay alimentos acá"}
      </p>
      <p className="mt-0.5">{query.trim() ? "Probá con una palabra más corta." : "Probá en otro estante."}</p>
      <Button variant="secondary" onClick={onClear} className="mt-5 h-11 rounded-full px-4 lg:h-9">
        Ver todos
      </Button>
    </div>
  );
}

/** Cuáles están en los planes: lo que se eligió vale desde el toque, hasta que llega la página revalidada. */
function useChoices(foods: readonly FoodRow[]) {
  const [choices, setChoices] = useState<Choices>(new Map());
  // También cuando cambian las elecciones: la página nueva puede llegar antes que la respuesta.
  useEffect(() => setChoices((prev) => confirm(prev, foods)), [foods, choices]);
  const isActive = useCallback((food: FoodRow) => choices.get(food.id)?.on ?? food.active, [choices]);

  /** Cuántas veces se prendió o apagó cada uno: la última es la que vale. */
  const turns = useRef(new Map<string, number>());
  const setActive = useCallback(async (food: FoodRow, on: boolean): Promise<void> => {
    const turn = (turns.current.get(food.id) ?? 0) + 1;
    turns.current.set(food.id, turn);
    setChoices((prev) => choose(prev, food.id, on, turn));
    let failed = false;
    try {
      await setFoodActiveAction(food.id, on);
    } catch {
      failed = true;
    }
    // Mientras se guardaba se eligió otra cosa: el aviso lo da esa.
    if (turns.current.get(food.id) !== turn) return;
    if (failed) {
      setChoices((prev) => reject(prev, food.id, turn));
      notify.error();
      return;
    }
    setChoices((prev) => save(prev, food.id, turn));
    const toastId = `food-inactive:${food.id}`;
    if (on) {
      notify.dismiss(toastId);
      notify.saved("Vuelve a aparecer en tus planes");
    } else {
      notify.undo("Ya no aparece en tus planes", () => setActive(food, true), { id: toastId });
    }
  }, []);
  return { isActive, setActive };
}
