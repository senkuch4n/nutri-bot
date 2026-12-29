"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CalendarX, Plus, SearchX } from "lucide-react";
import {
  APPOINTMENT_LIST_TEXT,
  PAGINATION_TEXT,
  DEFAULT_APPOINTMENT_LIST_FILTERS,
  activeAppointmentFilterCount,
  appointmentListQuery,
  appointmentPageForToday,
  buildAppointmentListRows,
  countAppointmentsByStatus,
  groupAppointmentRowsByDay,
  matchesAppointmentFilters,
  monthName,
  monthTitle,
  paginateAppointmentDays,
  parseAppointmentListFilters,
  shiftMonthKey,
  type AppointmentListFilters,
} from "@nutri-bot/core";
import { Pagination } from "@/components/pagination";
import { Button, EmptyState } from "@/components/ui";
import { usePendingDeletions } from "@/lib/deferred-delete";
import { replaceUrlInRouter } from "@/lib/patient-tab-route";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";
import { useScreenSearchParams } from "@/lib/use-screen-search-params";
import { appointmentCancelKey, useScheduleAppointmentCancel } from "../appointment-cancel";
import type { SelectedAppointment } from "../appointment-detail-sheet";
import { NewAppointmentModal, type ServiceOption } from "../new-appointment-modal";
import type { TurnosAppointment } from "./data";
import { toListInput, toSelectedAppointment } from "./appointment-dto";
import { AppointmentDetailDialog } from "./appointment-detail-dialog";
import { AppointmentStatusCards } from "./appointment-status-cards";
import { AppointmentsList } from "./appointments-list";
import { STATUS_OPTIONS, TurnosFilters } from "./turnos-filters";

const T = APPOINTMENT_LIST_TEXT;

/** ← → del mes, como los del calendario: la flecha se corre hacia donde va. */
const monthNavButton =
  "group relative inline-flex size-10 items-center justify-center rounded-full bg-secondary press-sm touch-target transition-colors duration-hover hover:bg-secondary/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const NUDGE = "size-4 transition-transform duration-200 ease-out-soft motion-reduce:transform-none";
/** Lo que dura la entrada escalonada de la primera carga (globals.css, .home-enter). */
const INTRO_MS = 1300;
/** Turnos por página, en días completos. Los totales, los filtros y la búsqueda son siempre sobre todo el mes. */
const PAGE_SIZE = 20;

/** T15: mientras la cancelación con "Deshacer" está pendiente, el turno se ve como cancelado. */
function withPendingCancel(a: TurnosAppointment, pending: ReadonlySet<string>): TurnosAppointment {
  return pending.has(appointmentCancelKey(a.id)) ? { ...a, status: "CANCELLED", cancelReason: null } : a;
}

/** T10/T11: "/turnos" + query de mes y filtros (el mes en curso se escribe sin ?mes). */
function turnosHref(month: string, currentMonth: string, filters: AppointmentListFilters): string {
  const q = appointmentListQuery(month === currentMonth ? null : month, filters);
  return q ? `/turnos?${q}` : "/turnos";
}

/** HU-021. Pantalla "Turnos": encabezado con mes y «Filtros», tarjetas que filtran por estado y los turnos del
 *  mes por día. Toda la derivación es de core. */
export function TurnosClient({
  appointments,
  month,
  currentMonth,
  nowISO,
  tz,
  currency,
  todayKey,
  services,
  filterServices,
}: {
  appointments: TurnosAppointment[];
  /** "yyyy-MM" que se muestra. */
  month: string;
  /** "yyyy-MM" en curso (se escribe sin ?mes). */
  currentMonth: string;
  /** T9: el instante lo fija el servidor. */
  nowISO: string;
  tz: string;
  currency: string;
  todayKey: string;
  /** Servicios activos, para "Nuevo turno". */
  services: ServiceOption[];
  /** Todos los servicios, para el filtro de servicio. */
  filterServices: { id: string; name: string }[];
}) {
  const router = useRouter();
  const searchParams = useScreenSearchParams();
  const wide = useMediaQuery("(min-width: 640px)", true);
  const [creating, setCreating] = useState(false);
  const [createOrigin, setCreateOrigin] = useState<HTMLElement | null>(null);
  // La entrada escalonada es solo de la primera carga; después la lista entra desde un lado.
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // T10: estado, pago y servicio salen de la URL (fuente de verdad). El buscador usa estado local (para
  // no mover el cursor) y escribe la URL en cada cambio.
  const urlFilters = parseAppointmentListFilters({
    estado: searchParams.get("estado"),
    pago: searchParams.get("pago"),
    servicio: searchParams.get("servicio"),
    q: searchParams.get("q"),
  });
  const [query, setQuery] = useState(urlFilters.query);
  const queryRef = useRef(query);
  queryRef.current = query;
  // Si la URL cambia desde afuera (p. ej. tocar "Turnos" en la sidebar), el buscador se resincroniza.
  useEffect(() => {
    if (urlFilters.query.trim() !== queryRef.current.trim()) setQuery(urlFilters.query);
  }, [urlFilters.query]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [origin, setOrigin] = useState<HTMLElement | null>(null);
  // T16: cambios del detalle mostrados al instante; se descartan cuando llegan DTOs nuevos (refresh).
  const [override, setOverride] = useState<{ source: TurnosAppointment[]; appt: SelectedAppointment } | null>(null);
  const scheduleCancel = useScheduleAppointmentCancel();

  const pending = usePendingDeletions();
  const effective = useMemo(() => appointments.map((a) => withPendingCancel(a, pending)), [appointments, pending]);
  const now = useMemo(() => new Date(nowISO), [nowISO]);
  const rows = useMemo(
    () => buildAppointmentListRows(effective.map(toListInput), now, tz, currency),
    [effective, now, tz, currency],
  );
  const filters: AppointmentListFilters = { ...urlFilters, query };
  const filtered = rows.filter((r) => matchesAppointmentFilters(r, filters));
  const counts = countAppointmentsByStatus(rows, filters);
  const pages = paginateAppointmentDays(groupAppointmentRowsByDay(filtered, tz, todayKey), PAGE_SIZE);
  // La página elegida vale para esta lista: con otro mes, filtro o búsqueda se vuelve a la inicial.
  const listKey = turnosHref(month, currentMonth, filters);
  const [chosenPage, setChosenPage] = useState<{ listKey: string; page: number } | null>(null);
  const page =
    chosenPage?.listKey === listKey ? Math.min(chosenPage.page, Math.max(1, pages.length))
    : month === currentMonth ? appointmentPageForToday(pages, todayKey)
    : 1;
  const days = pages[page - 1] ?? [];
  const listRef = useRef<HTMLDivElement>(null);
  const scrollToList = useRef(false);
  // Las páginas están al pie: la nueva se lee desde arriba.
  useEffect(() => {
    if (!scrollToList.current) return;
    scrollToList.current = false;
    const list = listRef.current;
    if (list && list.getBoundingClientRect().top < 0) list.scrollIntoView({ block: "start" });
  }, [page]);
  const filtering = activeAppointmentFilterCount(filters) > 0 || query.trim() !== "";

  // De qué lado entra la lista al cambiar de mes o de estado (nulo hasta el primer cambio), y el título, solo con el mes.
  const status = filters.status;
  const [seen, setSeen] = useState<{ month: string; status: typeof status; from: string | null; titleFrom: string | null }>({
    month,
    status,
    from: null,
    titleFrom: null,
  });
  if (seen.month !== month || seen.status !== status) {
    const monthChanged = seen.month !== month;
    const forward = monthChanged ? month > seen.month : STATUS_OPTIONS.indexOf(status) > STATUS_OPTIONS.indexOf(seen.status);
    setSeen({
      month,
      status,
      from: forward ? "2rem" : "-2rem",
      titleFrom: monthChanged ? (forward ? "1.25rem" : "-1.25rem") : seen.titleFrom,
    });
  }

  function goToPage(next: number) {
    scrollToList.current = true;
    setSeen((s) => ({ ...s, from: next > page ? "2rem" : "-2rem" }));
    setChosenPage({ listKey, page: next });
  }

  function writeFilters(next: AppointmentListFilters) {
    replaceUrlInRouter(turnosHref(month, currentMonth, next));
  }

  function changeQuery(value: string) {
    setQuery(value);
    writeFilters({ ...filters, query: value });
  }

  function showAll() {
    setQuery("");
    writeFilters(DEFAULT_APPOINTMENT_LIST_FILTERS);
  }

  const selected = useMemo((): SelectedAppointment | null => {
    if (!selectedId) return null;
    const dto = effective.find((a) => a.id === selectedId);
    const row = rows.find((r) => r.id === selectedId);
    if (!dto || !row) return null;
    if (override && override.source === appointments && override.appt.id === selectedId) return override.appt;
    return toSelectedAppointment(dto, row);
  }, [selectedId, effective, rows, override, appointments]);

  function openDetail(id: string, el: HTMLElement) {
    setOverride(null);
    setOrigin(el);
    setSelectedId(id);
  }

  const title = monthTitle(month);
  const prevMonth = shiftMonthKey(month, -1);
  const nextMonth = shiftMonthKey(month, 1);

  const newAppointmentButton = (
    <Button
      className="rounded-full bg-foreground text-background hover:bg-foreground/85 pressed:bg-foreground/75"
      onClick={(e) => {
        setCreateOrigin(e.currentTarget);
        setCreating(true);
      }}
    >
      <Plus aria-hidden />
      {T.newAppointment}
    </Button>
  );

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-title-1 font-medium">{T.title}</h1>
          <nav aria-label={T.monthNav.label} className="flex items-center gap-1">
            <Link
              href={turnosHref(prevMonth, currentMonth, filters)}
              className={monthNavButton}
              aria-label={T.monthNav.prev(monthTitle(prevMonth))}
              title="Mes anterior"
            >
              <ArrowLeft className={cn(NUDGE, "group-hover:-translate-x-0.5 group-active:-translate-x-1")} aria-hidden />
            </Link>
            <h2 className="min-w-36 text-center text-callout font-medium tabular-nums" aria-live="polite">
              <span
                key={month}
                className={cn("inline-block", seen.titleFrom && "home-swap")}
                style={{ "--from": seen.titleFrom } as CSSProperties}
              >
                {title}
              </span>
            </h2>
            <Link
              href={turnosHref(nextMonth, currentMonth, filters)}
              className={monthNavButton}
              aria-label={T.monthNav.next(monthTitle(nextMonth))}
              title="Mes siguiente"
            >
              <ArrowRight className={cn(NUDGE, "group-hover:translate-x-0.5 group-active:translate-x-1")} aria-hidden />
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-2">
          <TurnosFilters
            filters={filters}
            services={filterServices}
            wide={wide}
            resultCount={filtered.length}
            onChange={writeFilters}
            onQueryChange={changeQuery}
          />
          {newAppointmentButton}
        </div>
      </header>

      <AppointmentStatusCards
        counts={counts}
        status={status}
        onChange={(next) => writeFilters({ ...filters, status: next })}
      />

      <section aria-label={T.tableCaption(title)}>
        {/* El contador ya no se ve en la pantalla (vive en el pie de «Filtros»), pero se sigue anunciando. */}
        <p className="sr-only" aria-live="polite">
          {T.count(filtered.length)}
          {pages.length > 1 ? ` · ${PAGINATION_TEXT.status(page, pages.length)}` : null}
        </p>

        <div
          // Otro mes, otro estado u otra página es otra lista: entra entera desde su lado.
          key={`${month}:${status}:${page}`}
          ref={listRef}
          className={cn("scroll-mt-6", seen.from && "home-swap")}
          style={{ "--from": seen.from } as CSSProperties}
        >
          {days.length > 0 ? (
            <AppointmentsList days={days} intro={intro && seen.from === null} onOpen={openDetail} />
          ) : filtering ? (
            <EmptyState
              icon={SearchX}
              title={T.noMatches}
              action={
                <Button variant="secondary" onClick={showAll}>
                  {T.seeAll}
                </Button>
              }
            />
          ) : (
            <EmptyState icon={CalendarX} title={T.emptyMonth(monthName(month))} action={newAppointmentButton} />
          )}
        </div>
        <Pagination page={page} pages={pages.length} onChange={goToPage} className="mt-6" />
      </section>

      <NewAppointmentModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={() => router.refresh()}
        services={services}
        tz={tz}
        todayKey={todayKey}
        origin={createOrigin}
      />

      <AppointmentDetailDialog
        appt={selected}
        origin={origin}
        centered
        tz={tz}
        currency={currency}
        onClose={() => setSelectedId(null)}
        onChanged={() => router.refresh()}
        onUpdated={(next) => setOverride({ source: appointments, appt: next })}
        onCancel={scheduleCancel}
      />
    </div>
  );
}
