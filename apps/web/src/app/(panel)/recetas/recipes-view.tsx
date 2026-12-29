"use client";

import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, Plus, SearchX, SlidersHorizontal } from "lucide-react";
import { AnimatePresence, animateSingleValue, m, useMotionValue, useReducedMotionConfig, useTransform } from "motion/react";
import {
  EMPTY_RECIPE_FILTERS,
  RECIPE_MOMENTS,
  RECIPE_MOMENT_LABELS,
  RECIPE_TAGS,
  RECIPE_TAG_LABELS,
  RECIPE_TYPES,
  RECIPE_TYPE_LABELS,
  featuredRecipe,
  filterRecipes,
  hasActiveRecipeFilters,
  recipeShelves,
  type RecipeFilters,
  type RecipeMomentKey,
  type RecipeTypeKey,
} from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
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
import { SegmentedControl, type SegmentedOption } from "@/components/segmented-control";
import { Button, ButtonLink, EmptyState, cn, filledSurfaceClass } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import { useMediaQuery } from "@/lib/use-media-query";
import { useFocusRing } from "./focus-ring";
import { isHeldPress, isShortcut } from "./held-press";
import { useNewRecipe } from "./new-recipe-context";
import { createRecipeHistory } from "./recipe-history";
import { RecipeMark, RecipePanel, whole } from "./recipe-panel";
import { RecipeReading, type RecipeReadingView } from "./recipe-reading";
import { FRAME, HEAD_ROW, PANEL, ROWS, SIDE_COLUMN, STAGE } from "./recipes-frame";
import { recipesHref, type RecipeTab } from "./recipes-href";
import { libraryOpacity, readingOpacity, wave } from "./recipes-motion";
import { settle } from "./settle";
import { ShelfMotion } from "./shelf-motion";

const MOMENTS: SegmentedOption<RecipeMomentKey | "ALL">[] = [
  { value: "ALL", label: momentLabel("Todas") },
  ...RECIPE_MOMENTS.map((value) => ({ value, label: momentLabel(RECIPE_MOMENT_LABELS[value]) })),
];
/** Cada opción mide lo que su texto. Guarda el ancho en negrita: al elegir otra, las demás no se corren. */
function momentLabel(text: string) {
  return (
    <span
      data-text={text}
      className="grid justify-items-center after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-text)]"
    >
      {text}
    </span>
  );
}
const NOUN: Record<RecipeTab, [one: string, many: string]> = {
  publicadas: ["receta", "recetas"],
  revisar: ["borrador", "borradores"],
  archivadas: ["archivada", "archivadas"],
};
const EMPTY: Record<RecipeTab, string> = {
  publicadas: "Todavía no hay recetas publicadas.",
  revisar: "No quedan borradores.",
  archivadas: "No hay recetas archivadas.",
};
const quietLinkClass =
  "relative rounded-md font-medium text-[var(--brand)] after:absolute after:inset-x-0 after:-inset-y-3.5 after:content-[''] pressed:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring more-contrast:underline";
/** Lo elegido se marca con el tono de la marca, sin el punto ni la tilde de la primitiva. */
const choiceClass =
  "h-10 rounded-2xl px-4 pl-4 data-[state=checked]:bg-[var(--brand-soft)] data-[state=checked]:font-medium data-[state=checked]:text-[var(--brand)] [&>span:first-child]:hidden";

/** Con más recetas que las que entran en una fila de tarjetas, un estante pasa a renglones. */
const STAND = 3;
/** Con tan pocas, las tarjetas se agrandan: el lado derecho no queda vacío. */
const FEW = 3;
/** Lo que tardan las entradas de la primera vez (home-enter y las de Recetas en globals.css, con su demora). */
const INTRO_MS = 1000;
/** Pausa al escribir después de la que se muestran los resultados: letra por letra, la pantalla no salta. */
const TYPING_MS = 160;
/** De 0 a 1: con el umbral de reposo por defecto, la página del celular terminaría con un saltito de un par de píxeles. */
const TRIP = { ...springs.standard, restDelta: 0.0005, restSpeed: 0.005 };
/** Irse es más rápido que llegar: lo que se cierra ya no interesa. */
const TRIP_BACK = { ...TRIP, visualDuration: 0.28 };
const SIDE_SHIFT = 24;

/**
 * Biblioteca de recetas de un estado. El panel verde muestra la destacada y a la derecha están las demás, por momento del día.
 * Al elegir una, el panel no se mueve: pasa a ser esa receta, y solo cambia el lado derecho. En el celular, la receta es una
 * página que entra desde la derecha. La biblioteca queda montada, con su scroll y sus filtros.
 */
export function RecipesView({ tab, counts, recipes }: { tab: RecipeTab; counts: Record<RecipeTab, number>; recipes: RecipeReadingView[] }) {
  const router = useRouter();
  const newRecipe = useNewRecipe();
  const [near, setNear] = useState(false);
  const inUrl = useSearchParams()?.get("receta") ?? null;
  const [filters, setFilters] = useState<RecipeFilters>(EMPTY_RECIPE_FILTERS);
  // Todos juntos: si solo esperara la búsqueda, al limpiar se vería un instante la vieja sin los otros filtros.
  const applied = useDeferredValue(filters);
  const results = useMemo(() => ({ list: filterRecipes(recipes, applied), filters: applied }), [recipes, applied]);
  const shown = results.list;
  // La cuenta sigue a cada letra; el panel y los estantes cambian juntos y una sola vez, al hacer una pausa.
  const {
    list: found,
    filters: { moment, query },
  } = useSettled(results, applied.query);
  const featured = useMemo(() => featuredRecipe(found), [found]);
  const shelves = useMemo(() => recipeShelves(found.filter((r) => r !== featured), moment), [found, featured, moment]);

  // Lo pedido manda sobre la dirección, que llega después. Una receta que no está en esta lista no se abre.
  const [askedId, setAskedId] = useState(inUrl);
  const opened = recipes.find((r) => r.id === askedId) ?? null;
  const openedId = opened?.id ?? null;
  // La que está montada: al cerrar sigue hasta que termina de irse.
  const [mountedId, setMountedId] = useState(openedId);
  if (openedId && openedId !== mountedId) setMountedId(openedId);
  const mounted = recipes.find((r) => r.id === mountedId) ?? null;

  const arrivedWith = useRef(inUrl);
  const history = useRef<ReturnType<typeof createRecipeHistory> | null>(null);
  useEffect(() => {
    const own = (history.current ??= createRecipeHistory(window, setAskedId));
    window.addEventListener("popstate", own.popped);
    return () => window.removeEventListener("popstate", own.popped);
  }, []);
  const unknown = inUrl !== null && !recipes.some((r) => r.id === inUrl);
  useEffect(() => {
    if (unknown) history.current?.forget(inUrl, recipesHref(tab));
    else {
      history.current?.synced();
      // Si se la creó desde otra lista (los borradores), detrás está aquella: cerrarla deja en las publicadas.
      if (inUrl && newRecipe?.takeSaved(inUrl) && arrivedWith.current !== inUrl) history.current?.adopt(inUrl);
    }
  }, [inUrl, unknown, tab, newRecipe]);
  const ring = useFocusRing();
  const open = useCallback(
    (id: string) => {
      ring.act();
      history.current?.open(id, recipesHref(tab, id));
    },
    [tab, ring],
  );
  const close = useCallback(() => {
    ring.act();
    history.current?.close(recipesHref(tab));
  }, [tab, ring]);

  // Un solo resorte va de la biblioteca (0) a la receta (1) y de él salen los dos lados: darse vuelta a mitad de camino sigue desde
  // lo que se ve, y cerrar es el mismo recorrido al revés.
  const narrow = useMediaQuery("(max-width: 767px)");
  const reduced = useReducedMotionConfig() ?? false;
  const trip = useMotionValue(openedId ? 1 : 0);
  const still = narrow || reduced;
  const outOpacity = useTransform(trip, (p) => (narrow ? 1 : libraryOpacity(p)));
  const outX = useTransform(trip, (p) => (still ? 0 : -SIDE_SHIFT * p));
  const inOpacity = useTransform(trip, (p) => (narrow ? 1 : readingOpacity(p)));
  const inX = useTransform(trip, (p) => (still ? 0 : SIDE_SHIFT * (1 - p)));
  const libraryX = useTransform(trip, (p) => (narrow && !reduced ? `${-100 * p}%` : "0%"));
  const pageX = useTransform(trip, (p) => (narrow && !reduced ? `${100 * (1 - p)}%` : "0%"));
  const pageOpacity = useTransform(trip, (p) => (narrow && reduced ? p : 1));
  const lastOpened = useRef(openedId);
  useLayoutEffect(() => {
    lastOpened.current = openedId;
    const target = openedId ? 1 : 0;
    const settled = () => {
      if (!lastOpened.current) setMountedId(null);
    };
    if (trip.get() === target && !trip.isAnimating()) settled();
    else animateSingleValue(trip, target, { ...(reduced ? fades.fast : target ? TRIP : TRIP_BACK), onComplete: settled });
    // `reduced` solo decide cómo se llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId, trip]);

  const rootRef = useRef<HTMLDivElement>(null);
  const libraryRef = useRef<HTMLDivElement>(null);
  // El foco acompaña: al abrir, o al llegar con una abierta, va a "Recetas"; al cerrar vuelve a donde se la eligió.
  const focusedFor = useRef<string | null>(null);
  useLayoutEffect(() => {
    const before = focusedFor.current;
    focusedFor.current = openedId;
    if (openedId === before) return;
    if (openedId) {
      ring.move(rootRef.current?.querySelector<HTMLElement>(`[data-reading="${CSS.escape(openedId)}"] [data-back]`));
      return;
    }
    const library = libraryRef.current;
    const row = before ? library?.querySelector<HTMLElement>(`[data-recipe="${CSS.escape(before)}"]`) : null;
    ring.move(row ?? library?.querySelector<HTMLElement>("[data-featured]") ?? library);
    // El scroll no se toca, salvo que el renglón haya quedado fuera de la vista (al llegar con la receta ya abierta).
    const scroller = narrow ? library : row?.closest<HTMLElement>("[data-shelves]");
    if (!row || !scroller) return;
    const box = scroller.getBoundingClientRect();
    const at = row.getBoundingClientRect();
    if (at.bottom <= box.top || at.top >= box.bottom) scroller.scrollTop += at.top - box.top - (box.height - at.height) / 2;
    // `narrow` solo dice quién scrollea.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedId]);

  useEffect(() => {
    if (!openedId) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      // Si había algo más arriba (el menú del celular), ese Escape ya fue suyo.
      if (e.key === "Escape" && !e.defaultPrevented) close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openedId, close]);

  // Los estantes son una sola parada del teclado; adentro se anda con las flechas.
  const [cursor, setCursor] = useState<string | null>(null);
  const shelved = shelves.flatMap((s) => s.recipes);
  const few = shelved.length <= FEW;
  const stop = shelved.find((r) => r.id === cursor)?.id ?? shelved[0]?.id;

  // La entrada escalonada es solo la primera vez; lo que aparece al filtrar se funde.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // Con memo: abrir y cerrar una receta, o recorrer las barras, no vuelve a armar una lista que puede ser larga.
  const rows = useMemo(() => {
    const turn = new Map(shelves.flatMap((s) => s.recipes).map((r, i) => [r.id, i]));
    return shelves.map(({ key: shelf, title, recipes: on }, s) => {
      const size = few ? "large" : on.length > STAND ? "row" : "card";
      return (
        <div key={shelf} className="pt-6 md:pt-7">
          <h3 key={size} data-flip={`estante ${shelf} ${size}`} className={cn("text-title-3 font-medium", intro && "home-enter")} style={{ "--i": 1 + s } as CSSProperties}>
            {title}
          </h3>
          <ul className={cn("-mx-3 mt-2 grid", size === "row" ? ROWS : "-mx-2 grid-cols-3 [@container_(min-width:33rem)]:-mx-3 [@container_(min-width:33rem)]:gap-x-2")}>
            {on.map((r) => (
              <li key={`${r.id} ${size}`} data-flip={`${r.id} ${size}`} className="min-w-0">
                <RecipeRow
                  recipe={r}
                  size={size}
                  order={intro ? wave(turn.get(r.id) ?? 0) : null}
                  stop={r.id === stop}
                  onOpen={open}
                  onCursor={setCursor}
                />
              </li>
            ))}
          </ul>
        </div>
      );
    });
  }, [shelves, few, intro, stop, open]);

  const change = (next: Partial<RecipeFilters>) => setFilters((prev) => ({ ...prev, ...next }));
  // El botón desaparece al limpiar: el foco va al buscador.
  const clear = () => {
    setFilters(EMPTY_RECIPE_FILTERS);
    libraryRef.current?.querySelector<HTMLElement>('input[type="search"]')?.focus();
  };
  const picked = (filters.type ? 1 : 0) + filters.tags.length;
  const filtering = hasActiveRecipeFilters(filters);
  const none = counts.publicadas + counts.revisar + counts.archivadas === 0;
  const noun = NOUN[tab][recipes.length === 1 ? 0 : 1];

  // En el celular el panel de la biblioteca sigue siendo el de la destacada: la receta trae el suyo.
  const onPanel = narrow ? featured : (opened ?? featured);
  const openLabel = (r: RecipeReadingView) => (r.type ? RECIPE_TYPE_LABELS[r.type] : null);

  return (
    // Ocupa el workspace entero (los márgenes son el padding de main) y scrollea por dentro. En una ventana baja, como un celular
    // acostado, lo de adentro conserva el alto que necesita el panel y scrollea entero.
    <div
      ref={rootRef}
      onKeyDownCapture={(e) => {
        if (isHeldPress(e) && (e.target as HTMLElement).closest("[data-recipe], [data-featured], [data-back]")) e.preventDefault();
      }}
      className="ink-accent relative -mx-6 -my-8 h-[calc(100dvh-3.5rem)] overflow-x-clip overflow-y-auto bg-background lg:-mx-10 lg:h-[calc(100dvh-1.25rem)] lg:rounded-[1.75rem]"
    >
      <div className={STAGE}>
      <m.div
        ref={libraryRef}
        layoutScroll
        data-library
        tabIndex={-1}
        style={{ x: libraryX }}
        className={cn(FRAME, "absolute inset-0 focus-visible:outline-none max-md:overflow-y-auto max-md:overscroll-contain max-md:pb-10")}
      >
        <m.header
          inert={opened !== null}
          style={{ opacity: outOpacity }}
          className={cn(HEAD_ROW, "flex items-center gap-x-3 gap-y-3 max-md:mb-4 max-md:flex-wrap md:gap-x-2 xl:gap-x-3")}
        >
          {/* En el celular el título comparte renglón con el botón, y lo demás va abajo. */}
          <div className="mr-auto max-md:contents md:shrink-0">
            <h1 className="text-title-1 font-medium max-md:mr-auto">Recetas</h1>
            {none ? null : (
              <div className="flex items-center gap-x-4 whitespace-nowrap text-subheadline tabular-nums max-md:order-2 max-md:-mt-2 max-md:w-full">
                <p role="status" className="text-muted-foreground">
                  {shown.length === recipes.length ? recipes.length : `${shown.length} de ${recipes.length}`} {noun}
                </p>
                {filtering && shelved.length > 0 ? (
                  <button type="button" onClick={clear} className={quietLinkClass}>
                    Limpiar filtros
                  </button>
                ) : null}
                {tab !== "publicadas" ? (
                  <Link href={recipesHref("publicadas")} className={quietLinkClass}>
                    Ver publicadas
                  </Link>
                ) : counts.revisar > 0 ? (
                  <Link href={recipesHref("revisar")} className={cn(quietLinkClass, filtering && "max-xl:hidden")}>
                    {counts.revisar === 1 ? "1 borrador para terminar" : `${counts.revisar} borradores para terminar`}
                  </Link>
                ) : null}
              </div>
            )}
          </div>
          {none ? null : (
            <div className="flex min-w-0 gap-2 max-md:order-3 max-md:w-full">
              <SearchPill
                value={filters.query}
                onChange={(value) => change({ query: value })}
                label="Receta o ingrediente"
                clearLabel="Borrar la búsqueda"
                className="min-w-0 flex-1 md:w-[15.5rem] lg:w-[14.25rem] xl:w-64"
              />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      filledSurfaceClass,
                      "press flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-callout tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring xl:px-5",
                      picked > 0 && "bg-[var(--brand-soft)] font-medium text-[var(--brand)]",
                    )}
                  >
                    <SlidersHorizontal className="size-4" strokeWidth={1.75} aria-hidden />
                    {/* Con poco lugar queda el ícono: es del buscador. */}
                    <span className="max-xl:sr-only">Filtros</span>
                    {picked > 0 ? <span>{picked}</span> : null}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" sideOffset={8} className="max-h-[min(38rem,80dvh)] w-64 max-w-[calc(100vw-2rem)] rounded-3xl p-2">
                  <DropdownMenuLabel className="px-4">Tipo</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={filters.type ?? "ALL"} onValueChange={(v) => change({ type: v === "ALL" ? null : (v as RecipeTypeKey) })}>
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
                      onCheckedChange={(on) => change({ tags: on ? [...filters.tags, t] : filters.tags.filter((x) => x !== t) })}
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
            </div>
          )}
          <ButtonLink
            href="/recetas/nueva"
            data-new-recipe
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
            className="shrink-0 rounded-full max-md:order-1"
          >
            <Plus aria-hidden />
            <span data-morph-id="nueva-receta">Nueva receta</span>
          </ButtonLink>
        </m.header>

        {recipes.length === 0 ? (
          <BrandSurface className="home-enter flex flex-col justify-center rounded-[1.75rem] md:col-span-2 md:mb-6">
            {none ? (
              <EmptyState icon={BookOpen} title="Todavía no hay recetas" description="Cargá la primera y sumala a los planes de tus pacientes." />
            ) : (
              <EmptyState icon={BookOpen} title={EMPTY[tab]} />
            )}
          </BrandSurface>
        ) : (
          <>
            <RecipePanel
              recipe={onPanel}
              label={onPanel && (onPanel === opened ? openLabel(onPanel) : featuredLabel(onPanel, tab))}
              open={opened !== null && !narrow}
              intro={intro}
              inert={narrow && opened !== null}
              className={PANEL}
              action={
                featured ? (
                  <m.div inert={opened !== null} style={{ opacity: outOpacity }} className="shrink-0">
                    <Button
                      type="button"
                      data-featured
                      onClick={() => open(featured.id)}
                      aria-label={`Ver receta: ${featured.name}`}
                      className="h-11 rounded-full px-5"
                    >
                      Ver receta
                    </Button>
                  </m.div>
                ) : null
              }
            />

            <m.div
              data-side="library"
              inert={opened !== null}
              style={{ opacity: outOpacity, x: outX }}
              className={cn(SIDE_COLUMN, "flex flex-col max-md:mt-6")}
            >
              <div className={intro ? "home-enter" : undefined} style={{ "--i": 1 } as CSSProperties}>
                {/* Ocupa el ancho de la columna; donde los seis momentos no entran, se deslizan hasta el borde de la pantalla. */}
                <div className="-mx-6 -my-1 overflow-x-auto px-6 py-1 [scrollbar-width:none] md:-ml-1 md:pl-1 lg:-mr-10 lg:pr-10">
                  <SegmentedControl
                    aria-label="Momento del día"
                    size="lg"
                    value={filters.moment ?? "ALL"}
                    onValueChange={(value) => change({ moment: value === "ALL" ? null : value })}
                    options={MOMENTS}
                    className="w-max min-w-full auto-cols-auto max-md:[&>button]:px-4 md:[&>button]:px-[0.3125rem] md:[&>button]:text-footnote md:[@container_(min-width:25rem)]:[&>button]:px-[0.4375rem] md:[@container_(min-width:25rem)]:[&>button]:text-subheadline md:[@container_(min-width:29rem)]:[&>button]:px-3"
                  />
                </div>
              </div>

              {/* El margen negativo deja lugar al fondo de los renglones y al anillo de foco dentro del área con scroll. */}
              <ShelfMotion
                stamp={`${moment ?? "ALL"} ${shelved.map((r) => r.id).join(" ")} ${featured?.id ?? ""}`}
                onKeyDown={onArrows}
                className="-mx-3 px-3 md:-mr-6 md:min-h-0 md:flex-1 md:overflow-y-auto md:pb-10 md:pr-6 md:[mask-image:linear-gradient(to_top,transparent,black_2.5rem)] lg:-mr-10 lg:pr-10"
              >
                {rows}
                  {shelved.length === 0 ? (
                    <div data-flip="vacío" className="flex flex-col items-center gap-4 px-4 py-16 text-center text-callout text-muted-foreground md:flex-1 md:justify-center md:pb-24 md:pt-0">
                      <span className="grid size-16 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                        {found.length === 0 ? <SearchX className="size-7" strokeWidth={1.5} aria-hidden /> : <BookOpen className="size-7" strokeWidth={1.5} aria-hidden />}
                      </span>
                      <p>
                        {found.length > 0
                          ? filtering
                            ? "Es la única que coincide."
                            : "Por ahora es la única."
                          : query.trim()
                            ? `No hay recetas con «${query.trim()}».`
                            : "Ninguna receta coincide con estos filtros."}
                      </p>
                      {filtering ? (
                        <Button type="button" variant="secondary" className="rounded-full" onClick={clear}>
                          Limpiar filtros
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
              </ShelfMotion>
            </m.div>
          </>
        )}
      </m.div>

      {mounted ? (
        <m.div style={{ x: pageX, opacity: pageOpacity }} className={cn("absolute inset-0", !opened && "pointer-events-none", "md:pointer-events-none")}>
          {/* Pasar de una receta a otra sin volver: la anterior se va antes de que se lea la nueva. */}
          <AnimatePresence initial={false}>
            <m.div
              key={mounted.id}
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.18, delay: 0.07 } }}
              exit={{ opacity: 0, transition: { duration: 0.09 } }}
            >
              <RecipeReading recipe={mounted} label={openLabel(mounted)} open={opened !== null} onClose={close} opacity={inOpacity} x={inX} />
            </m.div>
          </AnimatePresence>
        </m.div>
      ) : null}
      </div>
    </div>
  );
}

/** Por qué está en el panel. */
function featuredLabel(r: RecipeReadingView, tab: RecipeTab): string {
  if (tab === "revisar") return "Para terminar";
  if (tab === "archivadas") return "Archivada";
  return r.perPortion ? "La de más proteína" : "Falta cuánto rinde";
}

/** `value`, salvo mientras se está escribiendo: ahí queda el anterior hasta que hay una pausa (settle.ts). */
function useSettled<T>(value: T, typed: string): T {
  const [kept, setSettled] = useState({ value, typed });
  const settled = settle(kept, value, typed);
  if (settled !== kept) setSettled(settled);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled({ value, typed }), TYPING_MS);
    return () => window.clearTimeout(timer);
  }, [value, typed]);
  return settled.value;
}

/** Con las flechas se va a la receta más cercana en esa dirección, aunque esté en otro estante. */
function onArrows(e: KeyboardEvent<HTMLElement>) {
  const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
  const here = document.activeElement;
  if (!way || isShortcut(e) || !here?.matches("[data-recipe]")) return;
  e.preventDefault();
  const [right, down] = way as [number, number];
  const a = here.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let least = Infinity;
  for (const row of e.currentTarget.querySelectorAll<HTMLElement>("[data-recipe]")) {
    if (row === here) continue;
    const b = row.getBoundingClientRect();
    const dx = b.left + b.width / 2 - a.left - a.width / 2;
    const dy = b.top + b.height / 2 - a.top - a.height / 2;
    const along = dx * right + dy * down;
    if (along < 8) continue;
    // Cuánto se corre hacia el costado: nada, si están una frente a la otra aunque no tengan el mismo ancho.
    const aside = down ? Math.max(0, b.left - a.right, a.left - b.right) : Math.max(0, b.top - a.bottom, a.top - b.bottom);
    if (right && aside > 0) continue;
    const cost = along + aside * 2.5 + (Math.abs(dx * down) + Math.abs(dy * right)) * 0.1;
    if (cost < least) [best, least] = [row, cost];
  }
  best?.focus();
}

/** Una receta del estante: tarjeta si hay pocas (grande si casi no hay otras), renglón si hay muchas. Con memo: abrir una no vuelve a dibujar las demás. */
const RecipeRow = memo(function RecipeRow({
  recipe,
  size,
  order,
  stop,
  onOpen,
  onCursor,
}: {
  recipe: RecipeReadingView;
  size: "row" | "card" | "large";
  /** Su turno en la ola de la llegada; null si no está llegando. */
  order: number | null;
  /** Es la parada del teclado de los estantes. */
  stop: boolean;
  onOpen: (id: string) => void;
  onCursor: (id: string) => void;
}) {
  const compact = size === "row";
  const kcal = recipe.perPortion ? (
    <span className={cn("whitespace-nowrap font-medium tabular-nums", compact ? "text-title-3" : "text-title-2 font-medium tracking-[-0.03em] [@container_(min-width:33rem)]:text-title-1 [@container_(min-width:33rem)]:font-medium")}>
      {whole.format(recipe.perPortion.kcal)} <span className="text-callout font-normal tracking-normal text-muted-foreground">kcal</span>
    </span>
  ) : (
    <span className="text-callout text-muted-foreground">Falta cuánto rinde</span>
  );
  return (
    <button
      type="button"
      data-recipe={recipe.id}
      tabIndex={stop ? 0 : -1}
      onClick={() => onOpen(recipe.id)}
      onFocus={() => onCursor(recipe.id)}
      className={cn(
        compact ? "press-sm" : "press",
        "w-full rounded-[1.25rem] text-left pressed:bg-secondary focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        compact ? "flex h-full min-h-[4.25rem] items-center gap-3.5 px-3 py-2.5" : "flex h-full flex-col items-start p-2 [@container_(min-width:33rem)]:p-3",
        order !== null && "home-enter",
      )}
      style={order === null ? undefined : ({ "--i": 1 + order * 0.45 } as CSSProperties)}
    >
      <RecipeMark recipe={recipe} size={size} intro={order} className={compact ? "h-10 w-12" : size === "card" ? "mb-3 h-[5.5rem] w-full [@container_(min-width:52rem)]:h-28" : "mb-4 h-36 w-full [@container_(min-width:33rem)]:h-44"} />
      {compact ? (
        <>
          <span className="min-w-0 flex-1 text-pretty break-words">{recipe.name}</span> <span className="shrink-0">{kcal}</span>
        </>
      ) : (
        <>
          <span className="order-2 mt-0.5 min-w-0 max-w-full text-pretty break-words text-callout [@container_(max-width:18rem)]:text-subheadline [@container_(min-width:33rem)]:text-body">{recipe.name}</span> {kcal}
        </>
      )}
    </button>
  );
});
