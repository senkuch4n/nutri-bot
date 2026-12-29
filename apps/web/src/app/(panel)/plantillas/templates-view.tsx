"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PLAN_SHAPE_TEXT, filterPlans, groupPlans, type Weekday } from "@nutri-bot/core";
import { EdgeBlur, EdgeFoot, useEdgeBlur } from "@/components/edge-blur";
import { SearchPill } from "@/components/search-pill";
import { Button } from "@/components/ui";
import { SaveScopeContext } from "@/lib/track-save";
import { useMediaQuery } from "@/lib/use-media-query";
import { Insist } from "./insist";
import { editorHref, firstToShow, stepTo } from "./library";
import { MenuList, rowId } from "./menu-list";
import type { MenuPaneHandle } from "./menu-pane";
import { MenuReader } from "./menu-reader";
import type { MenuView } from "./menu-view";
import { MenusContext } from "./menus-context";
import { ModeSwap } from "./mode-swap";
import { NewTemplateDialog } from "./new-template-dialog";
import { SEARCH_LINE } from "./search-line";
import { PlantillasTabs } from "./plantillas-tabs";
import { saves } from "./saves";
import { useOpenMenu } from "./use-open-menu";
import { usePush } from "./use-push";
import "./templates.css";

const T = PLAN_SHAPE_TEXT;

/**
 * Plantillas › Menús: la lista y, al lado, el menú elegido (diseño: 07-lectura). En el teléfono, uno por vez. `children` es ese mismo menú
 * para editarlo ([id]/page.tsx): ocupa el lugar del que se lee, y la lista sigue donde estaba.
 */
export function TemplatesView({ menus, children }: { menus: readonly MenuView[]; children?: ReactNode }) {
  const opened = useOpenMenu(saves.whenSaved);
  const { editing } = opened;
  const router = useRouter();

  // Irse mientras algo se guarda descarta en Next lo que devuelve: cuando termina, se trae de nuevo.
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    if (saves.saving()) saves.whenSaved(() => router.refresh());
  }, [editing, router]);
  useEffect(() => {
    // Se preguntó antes de recargar y se quedó: escribir la dirección (use-open-menu.ts) también descarta lo que se estaba guardando.
    const onBeforeUnload = () => {
      if (saves.saving()) saves.whenSaved(() => router.refresh());
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [router]);
  useEffect(() => {
    // Queda aunque la pantalla se vaya: lo que no se guardó se puede corregir desde cualquier otra.
    saves.open = (menu) => router.push(editorHref(menu, null), { scroll: false });
  }, [router]);

  const { open: { day }, setDay, done } = opened;
  const shared = useMemo(() => ({ day, setDay, done, saves }), [day, setDay, done]);
  const scope = useMemo(() => saves.scope(editing ?? ""), [editing]);
  if (menus.length === 0 && editing === null) return <FirstVisit />;
  return (
    <SaveScopeContext.Provider value={scope}>
      <MenusContext.Provider value={shared}>
        <Library menus={menus} opened={opened}>{children}</Library>
        <DrawSaved menus={menus} />
        <Insist active={opened.moving} />
      </MenusContext.Provider>
    </SaveScopeContext.Provider>
  );
}

/** Cuándo se insiste después de guardar, en ms. */
const INSIST = [60, 300, 1200];

/**
 * Con dos cambios guardados casi juntos, React (el de Next 15.5) a veces deja lo que devolvió el servidor sin dibujar hasta la próxima
 * actualización: la transición queda suspendida y nadie la despierta. Mientras no lleguen los menús nuevos, esto es esa actualización.
 */
function DrawSaved({ menus }: { menus: readonly MenuView[] }) {
  const [, insist] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const stop = useCallback(() => timers.current.splice(0).forEach(clearTimeout), []);
  useEffect(() => stop, [menus, stop]);
  useEffect(
    () =>
      saves.subscribe(() => {
        stop();
        if (!saves.saving()) timers.current = INSIST.map((ms) => setTimeout(() => insist((n) => n + 1), ms));
      }),
    [stop],
  );
  return null;
}

function Library({ menus, opened, children }: { menus: readonly MenuView[]; opened: ReturnType<typeof useOpenMenu>; children: ReactNode }) {
  const [query, setQuery] = useState("");
  const order = useMemo(() => groupPlans(menus).flatMap((group) => group.plans), [menus]);
  const groups = useMemo(() => groupPlans(filterPlans(menus, query)), [menus, query]);
  const visible = useMemo(() => groups.flatMap((group) => group.plans.map(({ id }) => id)), [groups]);
  const slim = useMediaQuery("(max-width: 767px)");
  const { open: { menu: picked, day: pickedDay }, editing, alreadyMoved, pick, browse, setDay, close } = opened;

  const has = (id: string | null) => order.some((menu) => menu.id === id);
  const isOpen = editing !== null || has(picked);
  // Sin ninguno en la dirección, el que mejor muestra qué es un menú. En el teléfono, el que se está yendo sigue siendo el mismo.
  const [shown, setShown] = useState({ id: picked, day: pickedDay });
  const next = isOpen
    ? { id: editing ?? picked!, day: pickedDay }
    : slim && has(shown.id) ? shown : { id: order.length > 0 ? firstToShow(order).id : null, day: pickedDay };
  if (next.id !== shown.id || next.day !== shown.day) setShown(next);
  const current = next.id ?? "";
  const index = order.findIndex(({ id }) => id === current);
  // Uno recién creado se puede estar editando antes de llegar a la lista.
  const menu = order[index];
  const day: Weekday = next.day === null || next.day === "WEEK" ? (menu?.firstDay ?? "MON") : next.day;

  const sideRef = useRef<HTMLElement>(null);
  const listScroller = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const pane = useRef<MenuPaneHandle>(null);
  const layer = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const measureEdges = useEdgeBlur(listScroller, header, foot);
  // Al buscar cambia cuánto queda por debajo sin que nadie haga scroll.
  useLayoutEffect(measureEdges, [groups, measureEdges]);
  usePush(isOpen, { slim, instant: alreadyMoved, list: sideRef, reader: readerRef });

  // En el teléfono el foco va a lo que quedó adelante.
  const wasOpen = useRef(isOpen);
  // La entrada de las filas es una sola vez (templates.css).
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setIntro(false), 1000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (wasOpen.current === isOpen) return;
    wasOpen.current = isOpen;
    if (slim) (isOpen ? readerRef.current?.querySelector<HTMLElement>("[data-scroller]") : listRef.current)?.focus({ preventScroll: true });
  }, [isOpen, slim]);

  /** Trae la fila a la vista, sin que quede debajo del encabezado. */
  const reveal = useCallback((id: string) => {
    const [box, row] = [listScroller.current, document.getElementById(rowId(id))];
    if (!box || !row || !header.current) return;
    const { top, bottom } = row.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    // Arriba queda lugar para el nombre del grupo.
    const above = view.top + header.current.offsetHeight + 34 - top;
    // Y abajo, para que no quede en el difuminado.
    const below = bottom + 52 - view.bottom;
    if (above > 0) box.scrollTop -= above;
    else if (below > 0) box.scrollTop += below;
  }, []);
  // Quien llega con un menú en la dirección lo ve también en la lista.
  useEffect(() => reveal(current), []); // eslint-disable-line react-hooks/exhaustive-deps

  function search(value: string) {
    setQuery(value);
    if (listScroller.current) listScroller.current.scrollTop = 0;
  }

  /** En el teléfono, elegir es abrir: las flechas de un teclado externo solo recorren. */
  function step(id: string) {
    if (slim) setShown({ id, day: null });
    else browse(id);
    reveal(id);
  }

  function onListKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (slim) pick(current);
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

  function onReaderKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || event.defaultPrevented || editing !== null) return;
    if (slim) close();
    else listRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className="menus-screen ink-accent" data-open={isOpen} data-intro={intro || undefined}>
      <section ref={sideRef} aria-label="Lista de menús" inert={slim && isOpen} className="menus-list min-w-0 md:relative md:border-r md:border-border">
        <div ref={listScroller} className="flex h-full flex-col overflow-y-auto overscroll-contain">
          <header ref={header} onKeyDown={onSearchKey} className="sticky top-0 z-[2] shrink-0 px-4 pb-1 pt-3 md:px-7 md:pt-[1.125rem]">
            <EdgeBlur />
            <SideTitle action={<NewTemplateDialog compact />} />
            <SearchPill
              value={query}
              onChange={search}
              label={T.search}
              clearLabel={T.clearSearch}
              inputRef={searchRef}
              className={SEARCH_LINE}
            />
          </header>
          <p role="status" className="sr-only">{query.trim() === "" ? "" : T.count(visible.length)}</p>
          {visible.length > 0 ? (
            <MenuList groups={groups} query={query} current={current} onPick={pick} onKeyDown={onListKey} listRef={listRef} />
          ) : (
            <NoMatches
              query={query}
              onClear={() => {
                search("");
                searchRef.current?.focus();
              }}
            />
          )}
        </div>
        <EdgeFoot ref={foot} />
      </section>
      <article ref={readerRef} aria-labelledby="menu-title" onKeyDown={onReaderKey} className="menu-reader relative min-w-0 overflow-clip">
        <ModeSwap editing={editing} menu={current} layer={layer} still={slim && !isOpen}>
          {editing !== null ? children : menu ? (
            <MenuReader ref={pane} menu={menu} index={index} still={slim} day={day} onDay={setDay} onBack={close} layer={layer} />
          ) : null}
        </ModeSwap>
        <div ref={layer} className="pointer-events-none absolute inset-0 z-[1] overflow-clip" />
      </article>
    </div>
  );
}

function SideTitle({ action }: { action?: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 lg:min-h-9">
      <h1 className="sr-only">Plantillas</h1>
      <PlantillasTabs active="menus" />
      {action}
    </div>
  );
}

export function NoMatches({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="animate-fade-in px-4 py-16 text-center text-muted-foreground">
      <p className="text-balance text-headline text-foreground [overflow-wrap:anywhere]">{T.noMatches(query.trim())}</p>
      <p className="mt-0.5">Probá con otro nombre o con un alimento, como “lentejas”.</p>
      <Button variant="secondary" onClick={onClear} className="mt-5 h-11 rounded-full px-4 lg:h-9">
        {T.clearSearch}
      </Button>
    </div>
  );
}

const SAMPLE: [string, number][] = [["Desayuno", 3], ["Almuerzo", 3], ["Merienda", 2], ["Cena", 2]];

function FirstVisit() {
  return (
    <div className="menus-screen ink-accent max-md:overflow-y-auto" data-open="false">
      <section aria-label="Plantillas" className="px-4 pt-4 md:border-r md:border-border md:px-7 md:pt-[1.125rem]">
        <SideTitle />
        <p className="mt-3 text-callout text-muted-foreground">Todavía no hay menús.</p>
      </section>
      <section aria-labelledby="first-title" className="min-w-0 md:overflow-y-auto">
        <div className="menu-column px-4 pb-12 pt-6 md:px-6 md:pt-28 min-[1200px]:px-10">
          <h2 id="first-title" className="max-w-[30rem] text-balance text-title-1 font-semibold">Armá un menú una vez y usalo con cada paciente que lo necesite</h2>
          <p className="mt-2 max-w-[34rem] text-pretty text-body text-muted-foreground-vibrant">
            Un menú tiene sus comidas y cantidades. Al usarlo se copia como plan del paciente, y ahí lo ajustás.
          </p>
          <div className="mt-6">
            <NewTemplateDialog primary label="Crear mi primer menú" />
          </div>
          {/* Cómo va a quedar: las comidas, todavía sin escribir. */}
          <div aria-hidden className="menu-meals mt-14 [-webkit-mask-image:linear-gradient(#000_40%,transparent)] [mask-image:linear-gradient(#000_40%,transparent)]">
            {SAMPLE.map(([name, lines]) => (
              <div key={name} className="menu-meal">
                <p className="font-semibold leading-6">{name}</p>
                <div>
                  {Array.from({ length: lines }, (_, i) => (
                    <span key={i} className="block h-7 border-b border-border first:h-5" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
