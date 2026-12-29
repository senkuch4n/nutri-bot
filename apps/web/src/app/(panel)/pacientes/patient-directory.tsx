"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "motion/react";
import { LayoutGrid, Rows3, Search, SearchX, Users, X } from "lucide-react";
import {
  PAGINATION_TEXT,
  PATIENT_ARCHIVE_TEXT,
  PATIENT_DIRECTORY_TEXT,
  matchesPatientQuery,
  pageCount,
  patientCountLabel,
  patientStageCounts,
  type PatientDirectoryRow,
} from "@nutri-bot/core";
import { Pagination } from "@/components/pagination";
import { Button as PrimitiveButton } from "@/components/primitives/button";
import { Button, EmptyState, inputClass } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { useMediaQuery } from "@/lib/use-media-query";
import { setPatientModalOrigin } from "@/lib/patient-modal-origin";
import { warmPatientRecordWhenIdle } from "./warm-patient-record";
import { cn } from "@/lib/utils";
import { NameContactSheet } from "./name-contact-sheet";
import { PatientStageCards } from "./patient-stage-cards";
import { PatientCard, UnnamedCard, type PatientView } from "./patient-card";
import { PatientFilters, type PatientStageFilter } from "./patient-filters";

const T = PATIENT_DIRECTORY_TEXT;

/** Botones redondos del encabezado (buscar, vista). */
const headerIconButton =
  "relative inline-flex size-10 items-center justify-center rounded-full text-muted-foreground press-none touch-target transition-colors duration-hover hover:bg-overlay-hover hover:text-foreground pressed:bg-overlay-pressed aria-pressed:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Pacientes por página. Los totales, los filtros y la búsqueda son siempre sobre todos. */
const PAGE_SIZE = 15;
/** Lo que dura la entrada escalonada de la primera carga (globals.css, .home-enter). */
const INTRO_MS = 1300;

/** Fondo del botón de vista elegido: es uno solo y se desliza de uno al otro. */
function ViewPill() {
  return (
    <m.span
      aria-hidden
      layoutId="patient-view"
      className="absolute inset-0 -z-10 bg-black/[0.06]"
      style={{ borderRadius: 9999 }}
      transition={springs.toggle}
    />
  );
}

/** ¿El foco está en un lugar donde "/" es texto (o hay un diálogo abierto)? Entonces el atajo no actúa. */
function shortcutBlocked(target: EventTarget | null): boolean {
  if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return true;
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]'));
}

/** Pantalla "Pacientes": encabezado con buscar, «Filtros», vista y «Nuevo»; tarjetas con los totales;
 *  y la lista de tarjetas (o cuadrícula). Cada paciente abre su ficha en un modal. Los contactos sin nombre
 *  (HU-017c-1) son un filtro más, «Por completar», con el Sheet "Poner nombre". Las filas llegan armadas del
 *  servidor (`buildPatientDirectory`); acá solo se filtran. */
export function PatientDirectory({
  named,
  unnamed,
  archived = [],
  initialStage,
  newPatient,
}: {
  named: PatientDirectoryRow[];
  unnamed: PatientDirectoryRow[];
  /** HU-019 (D2): los archivados, que solo se ven con su filtro. */
  archived?: PatientDirectoryRow[];
  initialStage?: PatientStageFilter;
  /** Botón «Nuevo» (diálogo de alta que crece desde él), armado por la página. */
  newPatient?: ReactNode;
}) {
  const router = useRouter();
  const wide = useMediaQuery("(min-width: 640px)", true);
  const inputRef = useRef<HTMLInputElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [q, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [chosenStage, setStageFilter] = useState<PatientStageFilter>(
    initialStage ?? (named.length === 0 && unnamed.length > 0 ? "unnamed" : "all"),
  );
  // Al ponerle nombre a la última, «Por completar» desaparece y queda Total.
  const stage = chosenStage === "unnamed" && unnamed.length === 0 ? "all" : chosenStage;
  // `from`: de qué lado entra la página nueva (null = todavía no se cambió de página).
  const [paging, setPaging] = useState<{ page: number; from: string | null }>({ page: 1, from: null });
  // Buscar o filtrar vuelve a la primera página.
  const firstPage = () => setPaging((p) => (p.page === 1 ? p : { page: 1, from: "-2rem" }));
  const setQ = useCallback((value: string) => {
    setQuery(value);
    firstPage();
  }, []);
  const setStage = useCallback((value: PatientStageFilter) => {
    setStageFilter(value);
    firstPage();
  }, []);
  const [view, setView] = useState<PatientView>("list");
  const [editing, setEditing] = useState<PatientDirectoryRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const savedRef = useRef(false);
  // La entrada escalonada es solo de la primera carga: lo que vuelve al sacar un filtro entra con Motion.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const searching = q.trim() !== "";
  const counts = useMemo(() => patientStageCounts(named), [named]);
  // Las sin nombre tienen su propio filtro; buscando en Total aparecen al final (se encuentran por teléfono).
  const shown = useMemo(() => {
    const pool =
      stage === "unnamed" ? unnamed
      : stage === "archived" ? archived
      : stage !== "all" ? named.filter((r) => r.stage === stage)
      : searching ? [...named, ...unnamed]
      : named;
    return searching ? pool.filter((r) => matchesPatientQuery(r, q)) : pool;
  }, [named, unnamed, archived, q, searching, stage]);
  const pages = pageCount(shown.length, PAGE_SIZE);
  // Si la lista se achica (se archivó a alguien), queda en la última que exista.
  const page = Math.min(paging.page, pages);
  const pageRows = shown.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const scrollToList = useRef(false);
  function goToPage(next: number) {
    scrollToList.current = true;
    setPaging({ page: next, from: next > page ? "2rem" : "-2rem" });
  }
  // Las páginas están al pie: la nueva se lee desde arriba.
  useEffect(() => {
    if (!scrollToList.current) return;
    scrollToList.current = false;
    const list = listRef.current;
    if (list && list.getBoundingClientRect().top < 0) list.scrollIntoView({ block: "start" });
  }, [page]);

  const focusSearch = useCallback(() => {
    setSearchOpen(true);
    // El campo se monta en este mismo render: el foco va en el próximo cuadro.
    requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
  }, []);
  const clearSearch = useCallback(() => {
    setQ("");
    focusSearch();
  }, [focusSearch, setQ]);
  const closeSearch = useCallback(() => {
    setQ("");
    setSearchOpen(false);
  }, [setQ]);

  // Q3: "/" abre el buscador, salvo que se esté escribiendo en otro campo o haya un diálogo abierto.
  useEffect(() => {
    function onKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (shortcutBlocked(e.target)) return;
      e.preventDefault();
      focusSearch();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [focusSearch]);

  // La ficha se abre en el modal de la ruta interceptada (`(directorio)/@modal`); el elemento tocado
  // queda guardado para que el diálogo crezca desde ahí.
  const openPatient = useCallback(
    (row: PatientDirectoryRow, origin: HTMLElement | null) => {
      setPatientModalOrigin(origin, { patientId: row.id, initials: row.initials, name: row.name, stage: row.stage, archived: row.archived });
      router.push(`/pacientes/${row.id}`, { scroll: false });
    },
    [router],
  );
  // Precarga (hasta el `loading` del modal) al apuntar o enfocar una fila: el clic ya no espera al
  // servidor para que el modal exista y empiece la animación. Next deduplica las precargas repetidas
  // y solo precarga en producción.
  const prefetchPatient = useCallback((row: PatientDirectoryRow) => router.prefetch(`/pacientes/${row.id}`), [router]);
  // Los módulos de la ficha, con la lista quieta: la primera apertura no los evalúa en pleno vuelo.
  useEffect(() => warmPatientRecordWhenIdle(), []);

  // Q4: Enter abre la ficha de la primera coincidencia (las que tienen nombre van primero).
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const first = searching ? shown[0] : undefined;
    if (first) openPatient(first, null);
  }

  function onSearchKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    if (q !== "") clearSearch();
    else closeSearch();
  }

  function openNameSheet(row: PatientDirectoryRow) {
    savedRef.current = false;
    setEditing(row);
    setSheetOpen(true);
  }

  const onSaved = useCallback((name: string) => {
    savedRef.current = true;
    setSheetOpen(false);
    notify.saved(T.setNameDone(name));
  }, []);

  // La fila que abrió el Sheet desaparece al guardar: el foco va a la tarjeta del filtro elegido. Si se
  // canceló, Radix lo devuelve al botón "Poner nombre".
  const onCloseAutoFocus = useCallback((event: Event) => {
    if (!savedRef.current) return;
    savedRef.current = false;
    event.preventDefault();
    cardsRef.current?.querySelector<HTMLElement>('[data-stage-cards] [aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);

  const empty = named.length === 0 && unnamed.length === 0 && archived.length === 0;
  const filtering = searching || stage !== "all";
  const noResults = shown.length === 0;
  // Los dos grupos que no están en Total se cuentan y se explican aparte.
  const group =
    stage === "unnamed" ? { rows: unnamed, description: T.incompleteDescription }
    : stage === "archived" ? { rows: archived, description: PATIENT_ARCHIVE_TEXT.archivedDescription }
    : null;
  const total = group ? group.rows.length : named.length + (searching && stage === "all" ? unnamed.length : 0);

  const header = (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <h1 className="text-title-1 font-medium">{T.title}</h1>
      <div className="flex items-center gap-1 sm:gap-2">
        {!empty ? (
          <>
            <button
              type="button"
              className={headerIconButton}
              aria-label={T.searchLabel}
              aria-expanded={searchOpen}
              aria-controls="patient-search"
              aria-keyshortcuts="/"
              onClick={() => (searchOpen ? closeSearch() : focusSearch())}
            >
              <Search className="size-5" strokeWidth={1.75} aria-hidden />
            </button>
            <PatientFilters stage={stage} wide={wide} hasUnnamed={unnamed.length > 0} onChange={setStage} />
            <div role="group" aria-label={T.viewLabel} className="flex items-center">
              <button
                type="button"
                className={cn(headerIconButton, "isolate")}
                aria-label={T.viewGrid}
                aria-pressed={view === "grid"}
                onClick={() => setView("grid")}
              >
                {view === "grid" ? <ViewPill /> : null}
                <LayoutGrid className="size-5" strokeWidth={1.75} aria-hidden />
              </button>
              <button
                type="button"
                className={cn(headerIconButton, "isolate")}
                aria-label={T.viewList}
                aria-pressed={view === "list"}
                onClick={() => setView("list")}
              >
                {view === "list" ? <ViewPill /> : null}
                <Rows3 className="size-5" strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          </>
        ) : null}
        {newPatient}
      </div>
    </header>
  );

  if (empty) {
    return (
      <div>
        {header}
        <EmptyState icon={Users} title={T.emptyTitle} description={T.emptyDescription} />
      </div>
    );
  }

  return (
    // `relative`: al cerrarse, el buscador sale del flujo (popLayout) y se ubica contra este contenedor.
    <div ref={cardsRef} className="relative">
      {header}

      <PatientStageCards
        counts={counts}
        unnamedCount={unnamed.length}
        archivedCount={archived.length}
        stage={stage}
        onChange={setStage}
      />

      <AnimatePresence initial={false} mode="popLayout">
        {searchOpen ? (
          <m.form
            key="search"
            role="search"
            onSubmit={onSubmit}
            className="relative mb-4"
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.98 }}
            transition={springs.quick}
          >
            <label htmlFor="patient-search" className="sr-only">
              {T.searchLabel}
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.75}
              aria-hidden
            />
            <input
              ref={inputRef}
              id="patient-search"
              type="search"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={onSearchKeyDown}
              placeholder={T.searchPlaceholder}
              className={cn(
                inputClass,
                "h-12 rounded-xl pl-11 pr-12 text-body-lg",
                "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none",
              )}
            />
            {q !== "" ? (
              <PrimitiveButton
                type="button"
                variant="plain"
                size="icon-lg"
                onClick={clearSearch}
                aria-label={T.clearSearch}
                className="absolute right-0.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X aria-hidden />
              </PrimitiveButton>
            ) : null}
          </m.form>
        ) : null}
      </AnimatePresence>

      {/* El contador no se ve (están las tarjetas), pero se sigue anunciando al filtrar. */}
      <p aria-live="polite" className="sr-only">
        {stage === "unnamed" && !searching
          ? T.incompleteCount(shown.length)
          : patientCountLabel(shown.length, total, group ? searching : filtering)}
        {pages > 1 ? ` · ${PAGINATION_TEXT.status(page, pages)}` : null}
      </p>

      {group && !noResults ? (
        <p key={stage} className="mb-3 animate-fade-in px-1 text-callout text-muted-foreground">{group.description}</p>
      ) : null}

      {noResults ? (
        <EmptyState
          icon={filtering ? SearchX : Users}
          title={
            searching ? T.noResultsTitle(q.trim())
            : stage === "archived" ? PATIENT_ARCHIVE_TEXT.archivedEmpty
            : stage === "all" ? T.emptyTitle
            : T.stageFilter[stage]
          }
          description={searching ? T.noResultsDescription : undefined}
          action={
            filtering ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setStage("all");
                  if (searching) clearSearch();
                }}
              >
                {searching ? T.clearSearch : T.clearFilters}
              </Button>
            ) : undefined
          }
        />
      ) : shown.length > 0 ? (
        <ul
          // Otra página es otra lista: entra entera desde su lado, en vez de cruzar 15 tarjetas con otras 15.
          key={page}
          ref={listRef}
          style={{ "--from": paging.from ?? 0 } as CSSProperties}
          className={cn(
            "relative scroll-mt-6",
            paging.from && "home-swap",
            view === "grid" ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "flex flex-col gap-3",
          )}
        >
          {/* Al filtrar o buscar, las que no van se desvanecen y el resto se acomoda; al cambiar de vista,
              cada tarjeta se desliza hasta su lugar nuevo. */}
          <AnimatePresence initial={false} mode="popLayout">
            {pageRows.map((row, i) => {
              const props = { row, view, onOpen: openPatient, onIntent: prefetchPatient };
              const card = row.name === null && !row.archived ? <UnnamedCard {...props} onSetName={openNameSheet} /> : <PatientCard {...props} />;
              const enter = {
                className: intro ? "home-enter" : undefined,
                style: { "--i": Math.min(i + 4, 14) } as CSSProperties,
              };
              return (
                <m.li
                  key={row.id}
                  data-patient={row.id}
                  layout="position"
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.97, transition: fades.fast }}
                  transition={springs.standard}
                  {...enter}
                >
                  {card}
                </m.li>
              );
            })}
          </AnimatePresence>
        </ul>
      ) : null}

      {!noResults ? <Pagination page={page} pages={pages} onChange={goToPage} className="mt-6" /> : null}

      <NameContactSheet
        row={editing}
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        onSaved={onSaved}
        onCloseAutoFocus={onCloseAutoFocus}
      />
    </div>
  );
}
