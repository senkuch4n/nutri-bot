"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "motion/react";
import { CalendarPlus, CalendarX, Check, CircleCheck, RotateCw, type LucideIcon } from "lucide-react";
import {
  AGENDA_TEXT,
  HOME_TEXT,
  appointmentDayAtTime,
  buildAppointmentListRows,
  capitalizeFirst,
  countAgendaDay,
  formatAppointmentWhen,
  formatPrice,
  homeDayStatus,
  patientInitials,
  type AppointmentListRow,
  type HomeWeek,
} from "@nutri-bot/core";
import { BlurredPhone } from "@/components/blurred-phone";
import { BrandSurface } from "@/components/brand-surface";
import { useConfirm } from "@/components/confirm";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { Button, cn } from "@/components/ui";
import { usePendingDeletions } from "@/lib/deferred-delete";
import { springs } from "@/lib/motion";
import type { SelectedAppointment } from "../appointment-detail-sheet";
import { appointmentCancelKey, useScheduleAppointmentCancel } from "../appointment-cancel";
import { AppointmentPaymentModal } from "../appointment-payment-modal";
import { NewAppointmentModal, type ServiceOption } from "../new-appointment-modal";
import { AppointmentDetailDialog } from "../turnos/appointment-detail-dialog";
import { StatusPill } from "../turnos/appointment-status-pill";
import { toListInput, toSelectedAppointment } from "../turnos/appointment-dto";
import type { TurnosAppointment } from "../turnos/data";

const T = HOME_TEXT;

// Paneles con el lenguaje de la ficha: el destacado tintado, el resto de contorno fino.
const PANEL = "rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-6";
const BLACK = "rounded-full bg-foreground text-background hover:bg-foreground/85 pressed:bg-foreground/75";
const QUIET = "rounded-full font-normal text-muted-foreground hover:bg-black/[0.05] hover:text-foreground";
/** Acción de una fila: suave, porque se repite en cada una (como «Poner nombre» en Pacientes). */
const SOFT =
  "rounded-full bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[oklch(0.48_0.11_var(--brand-hue)/0.18)] pressed:bg-[oklch(0.48_0.11_var(--brand-hue)/0.22)]";

/** Turno de entrada de cada tarjeta o barra (globals.css, .home-enter y .home-bar). */
const order = (i: number) => ({ "--i": i }) as CSSProperties;

/** Entrada en cascada de la fila `i` al cambiar de pestaña; con tope, para que la última no se haga esperar. */
const cascade = (i: number) => `${Math.min(i, 8) * 35}ms`;

/** Lo que tardan en terminar todas las entradas (.home-enter con su demora). */
const ARRIVAL_MS = 1500;

const AVATAR_HOVER = "transition-transform duration-300 ease-out-soft group-hover:scale-105 motion-reduce:transition-none";

type TodayTab = "pending" | "done";

export function HomeClient({
  greetingName,
  todayLabel,
  today,
  week,
  awaiting,
  next,
  nowISO,
  tz,
  currency,
  todayKey,
  services,
}: {
  greetingName: string | null;
  /** "Sábado, 31 de octubre". */
  todayLabel: string;
  /** Turnos de hoy que cuentan (confirmados, vinieron, no vinieron). */
  today: TurnosAppointment[];
  /** Turnos por día de esta semana (lunes a domingo). */
  week: HomeWeek;
  /** Turnos próximos esperando la seña. */
  awaiting: TurnosAppointment[];
  next: TurnosAppointment | null;
  nowISO: string;
  tz: string;
  currency: string;
  todayKey: string;
  services: ServiceOption[];
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const now = useMemo(() => new Date(nowISO), [nowISO]);
  const pending = usePendingDeletions();
  const scheduleCancel = useScheduleAppointmentCancel({ onCommitted: () => router.refresh() });

  const todayRows = useMemo(() => rowsOf(today, now, tz, currency), [today, now, tz, currency]);
  const awaitingRows = useMemo(
    () => rowsOf(awaiting.filter((a) => !pending.has(appointmentCancelKey(a.id))), now, tz, currency),
    [awaiting, pending, now, tz, currency],
  );
  const nextRow = useMemo(() => (next ? rowsOf([next], now, tz, currency)[0] : undefined), [next, now, tz, currency]);
  const count = countAgendaDay(
    today.map((a) => ({ status: a.status, startsAt: new Date(a.startsAt) })),
    now,
  );

  const [tab, setTab] = useState<TodayTab>("pending");
  // De qué lado entra la lista al cambiar de pestaña; nulo hasta el primer cambio.
  const [swapFrom, setSwapFrom] = useState<string | null>(null);
  // Las filas entran en cascada solo al abrir la pantalla: después, una fila nueva no espera turno.
  const [arriving, setArriving] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setArriving(false), ARRIVAL_MS);
    return () => clearTimeout(timer);
  }, []);
  const arrival = arriving ? "home-enter" : undefined;
  const [refreshes, setRefreshes] = useState(0);
  const shownToday = todayRows.filter(({ dto }) => (tab === "pending" ? dto.status === "CONFIRMED" : dto.status !== "CONFIRMED"));

  const [creating, setCreating] = useState(false);
  const [createOrigin, setCreateOrigin] = useState<HTMLElement | null>(null);
  const [selected, setSelected] = useState<SelectedAppointment | null>(null);
  const [detailOrigin, setDetailOrigin] = useState<HTMLElement | null>(null);
  const [paying, setPaying] = useState<{ dto: TurnosAppointment; row: AppointmentListRow } | null>(null);

  function openDetail({ dto, row }: { dto: TurnosAppointment; row: AppointmentListRow }, origin: HTMLElement) {
    setDetailOrigin(origin);
    setSelected(toSelectedAppointment(dto, row));
  }

  async function cancel(dto: TurnosAppointment, row: AppointmentListRow) {
    const ok = await confirm({
      title: AGENDA_TEXT.cancel.title(row.patientLabel),
      description: AGENDA_TEXT.cancel.description(appointmentDayAtTime(new Date(dto.startsAt), now, tz)),
      confirmLabel: AGENDA_TEXT.cancel.confirm,
      cancelLabel: AGENDA_TEXT.cancel.back,
    });
    if (ok) scheduleCancel(toSelectedAppointment(dto, row));
  }

  return (
    // Acento en negro, como la ficha y el plan (globals.css, .ink-accent).
    <div className="ink-accent">
      <h1 className="mb-6 text-title-1 font-medium">{T.navLabel}</h1>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Saludo y turnos de hoy, sobre la superficie de marca; el botón crea un turno (el diálogo crece desde él). */}
        <BrandSurface className="home-enter flex min-h-48 flex-col rounded-[1.75rem] p-6">
          <h2 className="text-title-2 font-semibold">{T.greeting(greetingName)}</h2>
          <p className="mt-0.5 text-callout text-foreground/75">{todayLabel}</p>
          <p className="mt-auto pt-6 text-callout text-foreground/75">{T.todayYouHave}</p>
          <p className="home-enter text-[2.75rem] font-semibold leading-tight tracking-tight tabular-nums" style={order(2)}>
            <RollingText text={T.todayCount(count.total)} />
          </p>
          {count.total > 0 ? (
            <p className="home-enter text-callout text-foreground/75" style={order(3)}>
              <RollingText text={homeDayStatus(count)} />
            </p>
          ) : null}
          <Button
            type="button"
            size="icon"
            aria-label={T.newAppointment}
            className={cn(
              BLACK,
              "home-enter absolute bottom-6 right-6 size-14 [&_svg]:size-5 [&_svg]:transition-transform [&_svg]:duration-300 [&_svg]:ease-out-soft hover:[&_svg]:scale-110 motion-reduce:[&_svg]:transition-none",
            )}
            style={order(4)}
            onClick={(e) => {
              setCreateOrigin(e.currentTarget);
              setCreating(true);
            }}
          >
            <CalendarPlus aria-hidden />
          </Button>
        </BrandSurface>

        {/* La semana de un vistazo: una barra por día, hoy en el color de acento. */}
        <section className={cn(PANEL, "home-enter flex min-h-48 flex-col")} style={order(1)}>
          <p className="text-title-2 font-normal text-muted-foreground">{T.weekLabel}</p>
          <p className="text-title-2 font-semibold tabular-nums">
            <RollingText text={T.todayCount(week.total)} />
          </p>
          <ul className="mt-auto flex gap-2 pt-5">
            {week.days.map((day, i) => (
              <li key={day.key} title={day.label} className="group/day flex flex-1 flex-col items-center gap-1.5">
                <span className="sr-only">{day.label}</span>
                <span aria-hidden className="flex h-12 w-full max-w-9 items-end overflow-hidden rounded-[0.625rem] bg-[var(--brand-soft)]">
                  {day.count > 0 ? (
                    <span
                      className={cn(
                        "home-bar w-full rounded-[0.625rem] bg-[var(--brand)] transition-[height,opacity] duration-300 ease-out-soft motion-reduce:transition-none",
                        !day.isToday && "opacity-35 group-hover/day:opacity-70",
                      )}
                      style={{ ...order(i), height: `${Math.max(25, day.fill * 100)}%` }}
                    />
                  ) : null}
                </span>
                <span
                  aria-hidden
                  className={cn("text-footnote", day.isToday ? "font-semibold text-[var(--brand)]" : "text-muted-foreground")}
                >
                  {day.letter}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* El próximo turno; toda la tarjeta abre su detalle. */}
        <section
          className={cn(PANEL, "home-enter group relative flex min-h-48 flex-col", nextRow && "press-sm hover:bg-[#f6f5f8]")}
          style={order(2)}
        >
          <p className="text-title-2 font-normal text-muted-foreground">{T.nextLabel}</p>
          {nextRow ? (
            <>
              <button
                type="button"
                onClick={(e) => openDetail(nextRow, e.currentTarget)}
                className="truncate text-left text-title-2 font-semibold outline-none after:absolute after:inset-0 after:rounded-[1.75rem] focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
              >
                {/* Si pasa a ser otro turno, el contenido nuevo entra con un fundido. */}
                <span key={nextRow.dto.id} className="home-swap">
                  <PatientLabel dto={nextRow.dto} row={nextRow.row} />
                </span>
              </button>
              <div key={nextRow.dto.id} className="home-swap mt-auto flex items-center gap-3 pt-5">
                <AccountAvatar seed={nextRow.dto.patient.id} initials={patientInitials(nextRow.dto.patient.name)} className={cn("size-12 shrink-0", AVATAR_HOVER)} />
                <div className="min-w-0">
                  <p className="truncate text-body font-medium tabular-nums">
                    {formatAppointmentWhen(nextRow.row.startsAt, now, tz)}
                  </p>
                  <p className="truncate text-callout text-muted-foreground">{nextRow.dto.service.name}</p>
                </div>
              </div>
            </>
          ) : (
            <p className="text-title-2 font-semibold">{AGENDA_TEXT.noNext}</p>
          )}
        </section>

        {/* Turnos de hoy: pendientes (confirmados) o completados (vinieron / no vinieron). */}
        <section className={cn(PANEL, "home-enter flex min-h-[28rem] flex-col")} style={order(3)}>
          <h2 className="text-title-2 font-medium">{T.todayListTitle}</h2>
          <div role="radiogroup" aria-label={T.todayTabs} className="mt-4 flex gap-2">
            {(["pending", "done"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={tab === value}
                onClick={() => {
                  if (value === tab) return;
                  setSwapFrom(value === "done" ? "1.25rem" : "-1.25rem");
                  setTab(value);
                }}
                className={cn(
                  "press relative isolate h-10 rounded-full px-4 text-callout font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  tab === value ? "text-background" : "bg-black/[0.04] text-foreground hover:bg-black/[0.07]",
                )}
              >
                {/* La pastilla negra es una sola y se desliza hasta la pestaña elegida. */}
                {tab === value ? (
                  <m.span
                    aria-hidden
                    layoutId="home-today-tab"
                    className="absolute inset-0 -z-10 bg-foreground"
                    style={{ borderRadius: 9999 }}
                    transition={springs.toggle}
                  />
                ) : null}
                {value === "pending" ? T.pending : T.done}
              </button>
            ))}
          </div>
          {shownToday.length === 0 ? (
            <div
              key={tab}
              style={{ "--from": swapFrom } as CSSProperties}
              className={cn("flex flex-1 flex-col items-center justify-center gap-3 py-10 text-muted-foreground", swapFrom && "home-swap")}
            >
              <EmptyIcon icon={CalendarX} />
              <p className="text-callout">{T.todayEmpty}</p>
            </div>
          ) : (
            <ul key={tab} style={{ "--from": swapFrom } as CSSProperties} className="mt-4 space-y-2">
              {shownToday.map(({ dto, row }, i) => (
                <li
                  key={dto.id}
                  className={swapFrom ? "home-swap" : arrival}
                  style={swapFrom ? { animationDelay: cascade(i) } : order(5 + Math.min(i, 8))}
                >
                  <button
                    type="button"
                    onClick={(e) => openDetail({ dto, row }, e.currentTarget)}
                    className="press group flex w-full items-center gap-3 rounded-2xl bg-black/[0.03] px-4 py-3 text-left hover:bg-black/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="w-12 shrink-0 text-callout font-medium tabular-nums">{row.timeLabel}</span>
                    <AccountAvatar seed={dto.patient.id} initials={patientInitials(dto.patient.name)} className={cn("size-9 shrink-0", AVATAR_HOVER)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body">
                        <PatientLabel dto={dto} row={row} />
                      </span>
                      <span className="block truncate text-footnote text-muted-foreground">{dto.service.name}</span>
                    </span>
                    {tab === "done" ? <StatusPill row={row} /> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Turnos esperando la seña: «Registrar seña» los confirma; «Cancelar», con Deshacer. */}
        <section className={cn(PANEL, "home-enter flex min-h-[28rem] flex-col lg:col-span-2")} style={order(4)}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-title-2 font-medium">{T.awaitingTitle}</h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={cn(QUIET, "-mr-2")}
              onClick={() => {
                setRefreshes((n) => n + 1);
                router.refresh();
              }}
            >
              {/* Una vuelta por clic, aunque no haya novedades: confirma que se buscó. */}
              <m.span
                aria-hidden
                className="inline-flex"
                initial={false}
                animate={{ rotate: refreshes * 360 }}
                transition={{ ...springs.standard, visualDuration: 0.6 }}
              >
                <RotateCw />
              </m.span>
              {T.refresh}
            </Button>
          </div>
          {/* La lista queda montada aunque se vacíe: así la última fila también sale animada. */}
          <ul className="relative mt-4 space-y-2">
            {/* Al confirmar o cancelar una, sale y las de abajo suben; con Deshacer vuelve a entrar. */}
            <AnimatePresence initial={false} mode="popLayout">
              {awaitingRows.map(({ dto, row }, i) => {
                const startsAt = new Date(dto.startsAt);
                return (
                  <m.li
                    key={dto.id}
                    layout="position"
                    initial={{ opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={springs.standard}
                  >
                    {/* La entrada va adentro: el transform de la fila es de Motion. */}
                    <div
                      className={cn(
                        "group flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-black/[0.03] px-4 py-3 transition-colors duration-200 hover:bg-black/[0.05]",
                        arrival,
                      )}
                      style={order(6 + Math.min(i, 8))}
                    >
                      <div className="flex min-w-0 flex-[1_1_16rem] items-center gap-3">
                        <AccountAvatar seed={dto.patient.id} initials={patientInitials(dto.patient.name)} className={cn("size-10 shrink-0", AVATAR_HOVER)} />
                        <div className="min-w-0">
                          <p className="truncate text-body font-medium">
                            <PatientLabel dto={dto} row={row} />
                          </p>
                          <p className="text-footnote tabular-nums text-muted-foreground">
                            {capitalizeFirst(formatAppointmentWhen(startsAt, now, tz))} · {dto.service.name}
                            {dto.depositAmount ? (
                              <span className="text-foreground"> · {T.depositOf(formatPrice(dto.depositAmount, currency))}</span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                      {/* Sin lugar al lado, bajan juntos y quedan contra el borde. */}
                      <div className="ml-auto flex shrink-0 items-center gap-1">
                        <Button type="button" variant="ghost" size="sm" className={QUIET} onClick={() => void cancel(dto, row)}>
                          {T.cancel}
                        </Button>
                        <Button type="button" variant="ghost" size="sm" className={SOFT} onClick={() => setPaying({ dto, row })}>
                          <Check aria-hidden />
                          {T.registerDeposit}
                        </Button>
                      </div>
                    </div>
                  </m.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {awaitingRows.length === 0 ? (
            <div className="home-enter flex flex-1 flex-col items-center justify-center gap-3 pb-10 pt-6 text-muted-foreground">
              <EmptyIcon icon={CircleCheck} />
              <p className="text-callout">{T.awaitingEmpty}</p>
            </div>
          ) : null}
        </section>
      </div>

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
        origin={detailOrigin}
        tz={tz}
        currency={currency}
        onClose={() => setSelected(null)}
        onChanged={() => router.refresh()}
        onUpdated={setSelected}
        onCancel={scheduleCancel}
      />

      {paying ? (
        <AppointmentPaymentModal
          open
          onClose={() => setPaying(null)}
          currency={currency}
          appointment={{
            id: paying.dto.id,
            label: `${paying.row.patientLabel} · ${paying.dto.service.name} · ${formatAppointmentWhen(new Date(paying.dto.startsAt), now, tz)}`,
            priceSnapshot: paying.dto.priceSnapshot,
            patientLabel: paying.row.patientLabel,
            depositAmount: paying.dto.depositAmount ?? undefined,
            balanceAmount: String(paying.row.payment.balance),
          }}
          onDone={() => {
            setPaying(null);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/** Nombre del paciente; sin nombre la etiqueta es su teléfono, que va desenfocado como en Pacientes. */
function PatientLabel({ dto, row }: { dto: TurnosAppointment; row: AppointmentListRow }) {
  return dto.patient.name?.trim() ? row.patientLabel : <BlurredPhone label={row.patientLabel} />;
}

/** Texto que, al cambiar, sube y deja entrar al nuevo desde abajo. */
function RollingText({ text }: { text: string }) {
  return (
    <span className="relative inline-flex">
      <AnimatePresence initial={false} mode="popLayout">
        <m.span
          key={text}
          className="whitespace-nowrap"
          initial={{ opacity: 0, y: "50%" }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: "-50%" }}
          transition={springs.standard}
        >
          {text}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

function EmptyIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="grid size-16 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
      <Icon className="size-7" strokeWidth={1.5} aria-hidden />
    </span>
  );
}

function rowsOf(dtos: TurnosAppointment[], now: Date, tz: string, currency: string) {
  const rows = buildAppointmentListRows(dtos.map(toListInput), now, tz, currency);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return dtos.flatMap((dto) => {
    const row = byId.get(dto.id);
    return row ? [{ dto, row }] : [];
  });
}
