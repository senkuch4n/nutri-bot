"use client";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, ChevronDown, Plus } from "lucide-react";
import {
  EMPTY_RECIPE_FILTERS,
  RECIPE_MOMENTS,
  RECIPE_MOMENT_LABELS,
  RECIPE_TAGS,
  RECIPE_TAG_LABELS,
  RECIPE_TYPES,
  RECIPE_TYPE_LABELS,
  filterRecipes,
  hasActiveRecipeFilters,
  recipeShelves,
  type RecipeFilters,
  type RecipeTypeKey,
} from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { EdgeBlur, EdgeFoot, useEdgeBlur } from "@/components/edge-blur";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { SearchPill } from "@/components/search-pill";
import { Button, ButtonLink, EmptyState } from "@/components/ui";
import { useMediaQuery } from "@/lib/use-media-query";
import { useOpenItem } from "@/lib/use-open-item";
import { whole } from "../alimentos/food-item";
import { useTyping } from "../alimentos/foods-typing";
import { stepTo } from "../plantillas/library";
import type { MenuPaneHandle } from "../plantillas/menu-pane";
import { SEARCH_LINE } from "../plantillas/search-line";
import { usePush } from "../plantillas/use-push";
import { useNewRecipe } from "./new-recipe-context";
import { RecipeList, rowId } from "./recipe-list";
import { RecipeReader, type RecipeReadingView } from "./recipe-reader";
import { recipesHref, type RecipeTab } from "./recipes-href";
import "../plantillas/templates.css";
import "../alimentos/alimentos.css";
import "./recetas.css";

const TITLE: Record<RecipeTab, string> = { publicadas: "Recetas", revisar: "Borradores", archivadas: "Archivadas" };
const EMPTY: Record<RecipeTab, string> = {
  publicadas: "Todavía no hay recetas publicadas.",
  revisar: "No quedan borradores.",
  archivadas: "No hay recetas archivadas.",
};
/** Lo elegido se marca con el tono de la marca, sin el punto ni la tilde de la primitiva. */
const choiceClass =
  "h-10 rounded-2xl px-4 pl-4 data-[state=checked]:bg-[var(--brand-soft)] data-[state=checked]:font-medium data-[state=checked]:text-[var(--brand)] [&>span:first-child]:hidden";

interface Props {
  tab: RecipeTab;
  counts: Record<RecipeTab, number>;
  recipes: RecipeReadingView[];
}

/**
 * Las recetas de un estado: la lista y, al lado, la elegida (diseño: recetas-numa/01-lista-y-receta). En el teléfono, una por vez. Es la
 * misma pantalla que Plantillas y Alimentos, con sus medidas y su movimiento.
 */
export function RecipesView(props: Props) {
  return props.recipes.length > 0 ? <Library {...props} /> : <NoRecipes {...props} />;
}

function Library({ tab, counts, recipes }: Props) {
  const router = useRouter();
  const newRecipe = useNewRecipe();
  // El orden de la lista entera, que dice hacia qué lado se avanza.
  const ids = useMemo(() => recipeShelves(filterRecipes(recipes, EMPTY_RECIPE_FILTERS), null).flatMap((s) => s.recipes.map(({ id }) => id)), [recipes]);

  const [filters, setFilters] = useState<RecipeFilters>(EMPTY_RECIPE_FILTERS);
  // Todos juntos: si solo esperara la búsqueda, al limpiar se vería un instante la vieja sin los otros filtros.
  const applied = useDeferredValue(filters);
  const shelves = useMemo(() => recipeShelves(filterRecipes(recipes, applied), applied.moment), [recipes, applied]);
  const visible = useMemo(() => shelves.flatMap((s) => s.recipes.map(({ id }) => id)), [shelves]);

  // ── La abierta ────────────────────────────────────────────────────────────────────────────────────────────────────
  const slim = useMediaQuery("(max-width: 767px)");
  const { open, alreadyMoved, pick, browse, close, adopt } = useOpenItem("/recetas", "receta");
  const isOpen = open !== null && ids.includes(open);
  // En el teléfono, la que se está yendo sigue siendo la misma.
  const [last, setLast] = useState(open);
  const current = isOpen ? open : slim && last !== null && ids.includes(last) ? last : ids[0]!;
  if (current !== last) setLast(current);
  const recipe = recipes.find(({ id }) => id === current)!;
  /** Abierta desde antes de este cambio: la siguiente se ve pasar. */
  const [settled, setSettled] = useState(isOpen);
  useEffect(() => setSettled(isOpen), [isOpen]);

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
  useLayoutEffect(measureEdges, [visible, measureEdges]);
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
    // Arriba queda lugar para el nombre del momento.
    const above = seen.top + header.current.offsetHeight + 34 - top;
    // Y abajo, para que no quede en el difuminado.
    const below = bottom + 52 - seen.bottom;
    if (above > 0) box.scrollTop -= above;
    else if (below > 0) box.scrollTop += below;
  }, []);
  // Quien llega con una receta en la dirección la ve también en la lista.
  useEffect(() => reveal(current), []); // eslint-disable-line react-hooks/exhaustive-deps

  // La recién creada: se la ve en la lista aunque se estuviera filtrando.
  const arrivedWith = useRef(open);
  const [created, setCreated] = useState<string | null>(null);
  useEffect(() => {
    if (open === null || !newRecipe?.takeSaved(open)) return;
    setFilters(EMPTY_RECIPE_FILTERS);
    setCreated(open);
    // Su entrada del historial ocupó la del modal: detrás está esta lista. Si se la creó desde los borradores, está aquella.
    if (arrivedWith.current !== open) adopt();
  }, [open, newRecipe, adopt]);
  useEffect(() => {
    if (created === null || !visible.includes(created)) return;
    reveal(created);
    setCreated(null);
  }, [created, visible, reveal]);

  function look(next: Partial<RecipeFilters>) {
    setFilters((prev) => ({ ...prev, ...next }));
    if (scroller.current) scroller.current.scrollTop = 0;
  }
  // Lo que se empieza a escribir se busca en todos los momentos; después se puede elegir uno.
  const search = (query: string) => look({ query, ...(filters.query ? {} : { moment: null }) });
  const clear = () => {
    look(EMPTY_RECIPE_FILTERS);
    searchRef.current?.focus();
  };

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

  const picked = (filters.type ? 1 : 0) + filters.tags.length;
  return (
    <div className="menus-screen ink-accent" data-open={isOpen} data-intro={intro || undefined}>
      <section ref={sideRef} aria-label="Lista de recetas" inert={slim && isOpen} className="menus-list min-w-0 md:relative md:border-r md:border-border">
        <div ref={scroller} className="flex h-full flex-col overflow-y-auto overscroll-contain">
          <header ref={header} onKeyDown={onSearchKey} className="sticky top-0 z-[2] shrink-0 px-4 pb-1 pt-3 md:px-7 md:pt-[1.125rem]">
            <EdgeBlur />
            <SideTitle tab={tab} counts={counts} count={visible.length} />
            <SearchPill value={filters.query} onChange={search} label="Buscar receta o ingrediente" clearLabel="Borrar la búsqueda" inputRef={searchRef} className={SEARCH_LINE} />
            <div role="group" aria-label="Momento del día" className="food-shelves">
              {[null, ...RECIPE_MOMENTS].map((moment) => (
                <button key={moment} type="button" aria-pressed={filters.moment === moment} onClick={() => look({ moment })} className="food-pick">
                  {moment === null ? "Todas" : RECIPE_MOMENT_LABELS[moment]}
                </button>
              ))}
            </div>
            <div className="food-order">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" data-active={picked > 0 || undefined} className="food-pick recipe-filter">
                    {picked > 0 ? `Filtros · ${picked}` : "Filtros"}
                    <ChevronDown aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" sideOffset={8} className="max-h-[min(38rem,80dvh)] w-64 max-w-[calc(100vw-2rem)] rounded-3xl p-2">
                  <DropdownMenuLabel className="px-4">Tipo</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={filters.type ?? "ALL"} onValueChange={(v) => look({ type: v === "ALL" ? null : (v as RecipeTypeKey) })}>
                    {["ALL" as const, ...RECIPE_TYPES].map((t) => (
                      <DropdownMenuRadioItem key={t} value={t} onSelect={(e) => e.preventDefault()} className={choiceClass}>
                        {t === "ALL" ? "Todos" : RECIPE_TYPE_LABELS[t]}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="px-4">Etiquetas</DropdownMenuLabel>
                  {RECIPE_TAGS.map((t) => (
                    <DropdownMenuCheckboxItem
                      key={t}
                      checked={filters.tags.includes(t)}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={(on) => look({ tags: on ? [...filters.tags, t] : filters.tags.filter((x) => x !== t) })}
                      className={choiceClass}
                    >
                      {RECIPE_TAG_LABELS[t]}
                    </DropdownMenuCheckboxItem>
                  ))}
                  {counts.archivadas > 0 && tab !== "archivadas" ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="h-10 rounded-2xl px-4" onSelect={() => router.push(recipesHref("archivadas"))}>
                        Ver archivadas ({counts.archivadas})
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
              <span>kcal por porción</span>
            </div>
          </header>
          <p role="status" className="sr-only">{hasActiveRecipeFilters(applied) ? `${whole.format(visible.length)} ${visible.length === 1 ? "receta" : "recetas"}` : ""}</p>
          {visible.length > 0 ? (
            <RecipeList
              shelves={shelves}
              titled={applied.moment === null}
              current={current}
              onPick={onPick}
              onKeyDown={onListKey}
              listRef={listRef}
              scroller={scroller}
              layer={rowsLayer}
            />
          ) : (
            <NoMatches query={applied.query} onClear={clear} />
          )}
        </div>
        <div ref={rowsLayer} className="pointer-events-none absolute inset-0 z-[1] overflow-clip" />
        <EdgeFoot ref={foot} />
      </section>
      <article ref={readerRef} aria-label="Receta" onKeyDown={onReaderKey} className="menu-reader relative min-w-0 overflow-clip">
        <RecipeReader ref={pane} recipe={recipe} index={ids.indexOf(current)} still={slim && !settled} onBack={close} layer={layer} />
        <div ref={layer} className="pointer-events-none absolute inset-0 z-[1] overflow-clip" />
      </article>
    </div>
  );
}

function SideTitle({ tab, counts, count }: { tab: RecipeTab; counts: Props["counts"]; count: number }) {
  return (
    <div className="flex min-h-11 items-center gap-4 lg:min-h-9">
      <h1 className="mr-auto text-lg font-semibold">
        {TITLE[tab]} {count > 0 ? <span className="ml-1 text-subheadline font-normal tabular-nums text-muted-foreground">{whole.format(count)}</span> : null}
      </h1>
      {tab !== "publicadas" ? (
        <Link href={recipesHref("publicadas")} className="food-pick text-subheadline">
          Ver publicadas
        </Link>
      ) : counts.revisar > 0 ? (
        <Link href={recipesHref("revisar")} className="food-pick text-subheadline">
          {counts.revisar === 1 ? "1 borrador" : `${whole.format(counts.revisar)} borradores`}
        </Link>
      ) : null}
      <NewRecipeButton />
    </div>
  );
}

/** De este círculo nace el modal (new-recipe-modal.tsx lo busca por `data-new-recipe`). */
function NewRecipeButton() {
  const newRecipe = useNewRecipe();
  const [near, setNear] = useState(false);
  return (
    <ButtonLink
      href="/recetas/nueva"
      data-new-recipe
      size="icon"
      aria-label="Nueva receta"
      title="Nueva receta"
      // Al acercarse se piden los alimentos: al hacer clic el formulario ya está.
      prefetch={near ? true : undefined}
      onPointerEnter={() => setNear(true)}
      onFocus={() => setNear(true)}
      onClick={(e) => {
        // Con una tecla modificadora es un enlace común: se abre en otra pestaña.
        if (!newRecipe || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        newRecipe.open();
      }}
      className="size-11 shrink-0 rounded-full lg:size-9"
    >
      <Plus aria-hidden />
    </ButtonLink>
  );
}

function NoMatches({ query, onClear }: { query: string; onClear: () => void }) {
  return (
    <div className="animate-fade-in px-4 py-16 text-center text-muted-foreground">
      <p className="text-balance text-headline text-foreground [overflow-wrap:anywhere]">
        {query.trim() ? `No hay recetas con «${query.trim()}»` : "Ninguna receta coincide"}
      </p>
      <p className="mt-0.5">{query.trim() ? "Probá con otro nombre o con un ingrediente." : "Probá con otro momento o con menos filtros."}</p>
      <Button variant="secondary" onClick={onClear} className="mt-5 h-11 rounded-full px-4 lg:h-9">
        Ver todas
      </Button>
    </div>
  );
}

function NoRecipes({ tab, counts }: Props) {
  const none = counts.publicadas + counts.revisar + counts.archivadas === 0;
  return (
    <div className="menus-screen ink-accent max-md:overflow-y-auto" data-open="false">
      <section aria-label="Recetas" className="px-4 pt-3 md:border-r md:border-border md:px-7 md:pt-[1.125rem]">
        <SideTitle tab={tab} counts={counts} count={0} />
        {tab !== "archivadas" && counts.archivadas > 0 ? (
          <Link href={recipesHref("archivadas")} className="food-pick mt-3 inline-block text-subheadline">
            Ver archivadas ({counts.archivadas})
          </Link>
        ) : null}
      </section>
      <div className="p-4 md:p-6">
        <BrandSurface className="flex h-full min-h-80 flex-col justify-center rounded-[1.75rem] more-contrast:border more-contrast:border-input">
          {none ? (
            <EmptyState icon={BookOpen} title="Todavía no hay recetas" description="Cargá la primera y sumala a los planes de tus pacientes." />
          ) : (
            <EmptyState icon={BookOpen} title={EMPTY[tab]} />
          )}
        </BrandSurface>
      </div>
    </div>
  );
}
