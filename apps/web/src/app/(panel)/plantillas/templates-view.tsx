"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { PLAN_SHAPE_TEXT, filterPlans, groupPlans } from "@nutri-bot/core";
import { EdgeBlur, useEdgeBlur } from "@/components/edge-blur";
import { SearchPill } from "@/components/search-pill";
import { Button } from "@/components/ui";
import { useMediaQuery } from "@/lib/use-media-query";
import { firstToShow, stepTo } from "./library";
import { MenuList, rowId } from "./menu-list";
import { MenuReader } from "./menu-reader";
import type { MenuView } from "./menu-view";
import { NewTemplateDialog } from "./new-template-dialog";
import { PlantillasTabs } from "./plantillas-tabs";
import { useOpenMenu } from "./use-open-menu";
import { usePush } from "./use-push";
import "./templates.css";

const T = PLAN_SHAPE_TEXT;

/** Plantillas › Menús: la lista y, al lado, el menú elegido (diseño: 07-lectura). En el teléfono, uno por vez. */
export function TemplatesView({ menus, initialMenu = null }: { menus: readonly MenuView[]; initialMenu?: string | null }) {
  if (menus.length === 0) return <FirstVisit />;
  return <Library menus={menus} initialMenu={initialMenu} />;
}

function Library({ menus, initialMenu }: { menus: readonly MenuView[]; initialMenu: string | null }) {
  const [query, setQuery] = useState("");
  const order = useMemo(() => groupPlans(menus).flatMap((group) => group.plans), [menus]);
  const groups = useMemo(() => groupPlans(filterPlans(menus, query)), [menus, query]);
  const visible = useMemo(() => groups.flatMap((group) => group.plans.map(({ id }) => id)), [groups]);
  const slim = useMediaQuery("(max-width: 767px)");
  const { picked, alreadyMoved, open, browse, close } = useOpenMenu(initialMenu);

  const has = (id: string | null) => order.some((menu) => menu.id === id);
  const isOpen = has(picked);
  // Sin ninguno en la dirección, el que mejor muestra qué es un menú. En el teléfono, el que se está yendo sigue siendo el mismo.
  const first = firstToShow(order).id;
  const [shown, setShown] = useState(isOpen ? picked! : first);
  const next = isOpen ? picked! : slim && has(shown) ? shown : first;
  if (next !== shown) setShown(next);
  const index = order.findIndex(({ id }) => id === next);
  const menu = order[index]!;

  const sideRef = useRef<HTMLElement>(null);
  const listScroller = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const readerScroller = useRef<HTMLDivElement>(null);
  useEdgeBlur(listScroller, header);
  usePush(isOpen, { slim, instant: alreadyMoved, list: sideRef, reader: readerRef });

  // En el teléfono el foco va a lo que quedó adelante.
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (wasOpen.current === isOpen) return;
    wasOpen.current = isOpen;
    if (slim) (isOpen ? readerScroller : listRef).current?.focus({ preventScroll: true });
  }, [isOpen, slim]);

  /** Trae la fila a la vista, sin que quede debajo del encabezado. */
  const reveal = useCallback((id: string) => {
    const [box, row] = [listScroller.current, document.getElementById(rowId(id))];
    if (!box || !row || !header.current) return;
    const { top, bottom } = row.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    // Arriba queda lugar para el nombre del grupo.
    const above = view.top + header.current.offsetHeight + 34 - top;
    const below = bottom + 12 - view.bottom;
    if (above > 0) box.scrollTop -= above;
    else if (below > 0) box.scrollTop += below;
  }, []);
  // Quien llega con un menú en la dirección lo ve también en la lista.
  useEffect(() => reveal(menu.id), []); // eslint-disable-line react-hooks/exhaustive-deps

  function search(value: string) {
    setQuery(value);
    if (listScroller.current) listScroller.current.scrollTop = 0;
  }

  /** En el teléfono, elegir es abrir: las flechas de un teclado externo solo recorren. */
  function step(id: string) {
    if (slim) setShown(id);
    else browse(id);
    reveal(id);
  }

  function onListKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (slim) open(menu.id);
      else readerScroller.current?.focus({ preventScroll: true });
      return;
    }
    const to = stepTo(visible, menu.id, event.key);
    if (to === null) return;
    event.preventDefault();
    if (to !== menu.id) step(to);
  }

  /** Del buscador a los resultados. */
  function onSearchKey(event: KeyboardEvent<HTMLElement>) {
    if ((event.key !== "ArrowDown" && event.key !== "Enter") || visible.length === 0 || event.target !== searchRef.current) return;
    event.preventDefault();
    if (!visible.includes(menu.id)) step(visible[0]!);
    listRef.current?.focus({ preventScroll: true });
  }

  function onReaderKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (slim) close();
    else listRef.current?.focus({ preventScroll: true });
  }

  return (
    <div className="menus-screen ink-accent" data-open={isOpen}>
      <section ref={sideRef} aria-label="Lista de menús" inert={slim && isOpen} className="menus-list min-w-0 md:border-r md:border-border">
        <div ref={listScroller} className="flex h-full flex-col overflow-y-auto overscroll-contain">
          <header ref={header} onKeyDown={onSearchKey} className="sticky top-0 z-[2] shrink-0 px-4 pb-1 pt-4 md:px-5 md:pt-3.5 lg:pt-[1.125rem]">
            <EdgeBlur />
            <SideTitle action={<NewTemplateDialog />} />
            <p className="mt-3 text-pretty text-callout text-muted-foreground-vibrant">Menús listos para reutilizar con tus pacientes.</p>
            <SearchPill
              value={query}
              onChange={search}
              label={T.search}
              clearLabel={T.clearSearch}
              inputRef={searchRef}
              className="mt-3 lg:[&_button]:size-9 lg:[&_input]:h-9 lg:[&_input]:text-callout lg:[&_svg]:size-4"
            />
          </header>
          <p role="status" className="sr-only">{query.trim() === "" ? "" : T.count(visible.length)}</p>
          {visible.length > 0 ? (
            <MenuList groups={groups} query={query} current={menu.id} onPick={open} onKeyDown={onListKey} listRef={listRef} />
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
      </section>
      <div className="contents" onKeyDown={onReaderKey}>
        <MenuReader menu={menu} index={index} still={slim} onBack={close} readerRef={readerRef} scrollerRef={readerScroller} />
      </div>
    </div>
  );
}

function SideTitle({ action }: { action?: ReactNode }) {
  return (
    <>
      <div className="flex min-h-11 items-center justify-between gap-4 lg:min-h-9">
        <h1 className="text-title-1 font-semibold">Plantillas</h1>
        {action}
      </div>
      <PlantillasTabs active="menus" className="mb-0 mt-3.5 [&>ul]:grid [&_a]:max-lg:h-10" />
    </>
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
      <section aria-label="Plantillas" className="px-4 pt-4 md:border-r md:border-border md:px-5 md:pt-3.5 lg:pt-[1.125rem]">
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
