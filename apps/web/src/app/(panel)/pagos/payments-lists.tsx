"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { AnimatePresence, m } from "motion/react";
import { Check, ChevronRight, Zap } from "lucide-react";
import {
  PAYMENT_MONTH_TEXT as T,
  PAYMENT_TEXT,
  capitalizeFirst,
  evenPages,
  formatPrice,
  monthName,
  owedWhen,
  patientInitials,
  paymentWhen,
  type CollectedDay,
  type OwedAppointment,
  type PaymentMonthTotals,
  type PaymentPatient,
} from "@nutri-bot/core";
import { BlurredPhone } from "@/components/blurred-phone";
import { PageSlide, Reveal } from "@/components/page-slide";
import { Pagination } from "@/components/pagination";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { Button } from "@/components/ui";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { AwaitingDeposit } from "./data";
import { UNDO_MS, type HeldCollection } from "./use-collections";

export const SOFT =
  "rounded-full bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[oklch(0.48_calc(0.11*var(--brand-chroma))_var(--brand-hue)/0.18)] pressed:bg-[oklch(0.48_calc(0.11*var(--brand-chroma))_var(--brand-hue)/0.22)]";
const PANEL = "rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-4 sm:p-6";
/** Las páginas se recortan en el borde del panel, no en el de la lista. */
const EDGE = "-mx-4 sm:-mx-6";
const INSET = "px-4 sm:px-6";
const TO_EDGE = cn(EDGE, INSET);
const GRAY = "rounded-full bg-secondary text-foreground hover:bg-[#eae9ed] pressed:bg-[#e3e2e7]";
const ROW = "group flex items-center gap-3 py-2.5 sm:gap-3.5";
const ACTION = "w-[5.25rem] sm:w-[6.25rem] shrink-0 px-0";
const OWED_PAGE = 8;
/** Cuánto espera «Cobrar todos» el segundo toque. */
const CONFIRM_MS = 5000;

const order = (i: number) => ({ "--i": i }) as CSSProperties;

export function PatientName({ patient }: { patient: PaymentPatient }) {
  return patient.name ? patient.name : <BlurredPhone label={patient.label} />;
}

export function PatientAvatar({ patient, className }: { patient: PaymentPatient; className?: string }) {
  return (
    <AccountAvatar
      seed={patient.id}
      initials={patientInitials(patient.name)}
      className={cn("isolate size-11 shrink-0 transition-transform duration-300 ease-out-soft group-hover:scale-105 motion-reduce:transition-none", className)}
    />
  );
}

/** Anillo que se vacía en `ms`, desde lo que ya pasó. */
function Countdown({ ms, elapsed, className }: { ms: number; elapsed: number; className?: string }) {
  // Se fija al montar: el resto lo lleva la animación.
  const [delay] = useState(-Math.max(0, elapsed));
  return (
    <svg viewBox="0 0 44 44" aria-hidden className={cn("absolute inset-0 size-full -rotate-90", className)}>
      <circle cx="22" cy="22" r="20.5" fill="none" strokeWidth="2.5" className="stroke-[var(--brand-soft)]" />
      <circle
        cx="22"
        cy="22"
        r="20.5"
        fill="none"
        strokeWidth="2.5"
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={1}
        className="countdown-ring stroke-[var(--brand)]"
        style={{ animationDuration: `${ms}ms`, animationDelay: `${delay}ms` }}
      />
    </svg>
  );
}

export function OwedPanel({
  ref,
  month,
  query,
  rows,
  held,
  awaiting,
  earlier,
  total,
  now,
  tz,
  currency,
  currentMonth,
  isCurrent,
  hrefOf,
  onCollect,
  onUndo,
  onOpen,
  onLeave,
}: {
  ref: Ref<HTMLElement>;
  month: string;
  query: string;
  /** Los que deben y los recién cobrados, en orden y ya filtrados por la búsqueda. */
  rows: readonly OwedAppointment[];
  held: ReadonlyMap<string, HeldCollection>;
  awaiting: readonly AwaitingDeposit[];
  earlier: readonly PaymentMonthTotals[];
  total: number;
  now: Date;
  tz: string;
  currency: string;
  currentMonth: string;
  isCurrent: boolean;
  hrefOf: (key: string) => string;
  onCollect: (rows: readonly OwedAppointment[], list: HTMLElement | null) => void;
  onUndo: (held: readonly HeldCollection[]) => void;
  /** Otro monto, o la seña de una reserva. */
  onOpen: (appointmentId: string, origin: HTMLElement) => void;
  onLeave: () => void;
}) {
  const searching = query !== "";
  const listKey = `${month}|${query}`;
  const [chosen, setChosen] = useState({ key: listKey, page: 1 });
  const pages = evenPages(rows, OWED_PAGE);
  const page = chosen.key === listKey ? Math.min(chosen.page, pages.length) : 1;
  const shown = pages[page - 1] ?? [];
  // Las filas se acomodan solo cuando entra o sale una: si no, tomarían cualquier corrimiento de la pantalla como propio.
  const shownIds = shown.map((r) => r.appointmentId).join();
  const listRef = useRef<HTMLDivElement>(null);
  const owed = rows.filter((r) => !held.has(r.appointmentId));
  const undoable = rows.flatMap((r) => {
    const h = held.get(r.appointmentId);
    return h && !h.expired ? [h] : [];
  });
  const price = (n: number) => formatPrice(n, currency);

  return (
    <section
      ref={ref}
      aria-labelledby="por-cobrar"
      className={cn(PANEL, "home-enter")}
      style={order(2)}
      onPointerLeave={onLeave}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onLeave();
      }}
    >
      <PanelTitle id="por-cobrar" title={T.owed}>
        {!searching && owed.length > 1 ? (
          <CollectAll key={month} count={owed.length} amount={price(total)} onCollect={() => onCollect(owed, listRef.current)} />
        ) : !searching && owed.length === 0 && undoable.length > 1 ? (
          <Button type="button" size="sm" className={cn(GRAY, "px-4")} onClick={() => onUndo(undoable)}>
            {T.undoAll}
          </Button>
        ) : null}
      </PanelTitle>

      <ul>
        <AnimatePresence initial={false}>
          {awaiting.map((a) => (
            <Reveal as="li" key={a.appointmentId}>
              <AwaitingRow row={a} now={now} tz={tz} price={price} onOpen={onOpen} />
            </Reveal>
          ))}
        </AnimatePresence>
      </ul>

      <div ref={listRef}>
        <PageSlide at={[month, page]} scope={query} className={EDGE} pageClassName={INSET}>
          <ul>
            <AnimatePresence initial={false} mode="popLayout">
              {shown.map((row) => {
                const h = held.get(row.appointmentId);
                const [day, time] = owedWhen(new Date(row.startsAt), now, tz).split(", ");
                return (
                  <m.li
                    key={row.appointmentId}
                    layout="position"
                    layoutDependency={shownIds}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={springs.standard}
                    className={ROW}
                  >
                    <button
                      type="button"
                      disabled={h !== undefined}
                      onClick={(e) => onOpen(row.appointmentId, e.currentTarget)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl text-left press-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring sm:gap-3.5"
                    >
                      <span className="relative shrink-0">
                        <PatientAvatar patient={row.patient} />
                        <AnimatePresence initial={false}>
                          {h ? (
                            <m.span
                              key="cobrado"
                              initial={{ opacity: 0, scale: 0.6 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.8 }}
                              transition={springs.toggle}
                              className="absolute inset-0 grid place-items-center rounded-full bg-[oklch(0.95_calc(0.025*var(--brand-glow))_var(--brand-hue))] text-[var(--brand)]"
                            >
                              <Check className="size-5" strokeWidth={2.5} aria-hidden />
                              {h.expired ? null : <Countdown ms={UNDO_MS} elapsed={Date.now() - h.at} />}
                            </m.span>
                          ) : null}
                        </AnimatePresence>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-callout font-medium">
                          <PatientName patient={row.patient} />
                        </span>
                        <span className="block truncate text-subheadline tabular-nums text-muted-foreground">
                          {h && !isCurrent ? (
                            <span className="text-[var(--brand)]">{T.countsIn(monthName(currentMonth))}</span>
                          ) : (
                            <>
                              <span className="sm:hidden">{price(row.balance)} · </span>
                              {day}
                              <span className="max-sm:hidden">
                                , {time} · {row.service}
                              </span>
                            </>
                          )}
                        </span>
                      </span>
                      <span
                        data-amount={row.appointmentId}
                        className={cn("text-callout font-medium tabular-nums transition-opacity duration-200 max-sm:hidden", h && "opacity-45")}
                      >
                        {price(row.balance)}
                      </span>
                    </button>
                    {h?.expired ? (
                      <span className={cn(ACTION, "text-center text-callout text-muted-foreground")}>{T.collected}</span>
                    ) : (
                      <Button
                        type="button"
                        data-action={row.appointmentId}
                        className={cn(h ? GRAY : SOFT, ACTION, "transition-colors")}
                        aria-label={h ? T.undoOf(row.patient.label) : T.collectOf(row.patient.label, price(row.balance))}
                        // Enter sostenido repite el clic: cobraría, desharía y volvería a cobrar.
                        onKeyDown={(e) => e.repeat && e.preventDefault()}
                        onClick={() => (h ? onUndo([h]) : onCollect([row], listRef.current))}
                      >
                        {h ? T.undo : T.collect}
                      </Button>
                    )}
                  </m.li>
                );
              })}
            </AnimatePresence>
          </ul>
          {searching && rows.length + awaiting.length === 0 ? <p className="py-3 text-callout text-muted-foreground">{T.noMatches}</p> : null}
        </PageSlide>
      </div>
      <Pager page={page} pages={pages.length} onChange={(next) => setChosen({ key: listKey, page: next })} />

      <AnimatePresence initial={false}>
        {earlier.length > 0 ? (
          <Reveal key="antes" className={TO_EDGE}>
            <ul className={cn("py-1", (shown.length > 0 || awaiting.length > 0) && "border-t border-black/[0.06]")}>
              {earlier.map((before) => (
                <li key={before.key}>
                  <Link
                    href={hrefOf(before.key)}
                    scroll={false}
                    className={cn(ROW, "rounded-2xl press-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring")}
                  >
                    <span
                      aria-hidden
                      className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-footnote font-medium text-muted-foreground transition-colors duration-hover group-hover:bg-[var(--brand-soft)] group-hover:text-[var(--brand)]"
                    >
                      {capitalizeFirst(monthName(before.key).slice(0, 3))}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-callout font-medium">{T.earlier(monthName(before.key))}</span>
                      <span className="block truncate text-subheadline text-muted-foreground">{T.appointments(before.owedCount)}</span>
                    </span>
                    <span className="text-callout font-medium tabular-nums">{price(before.owed)}</span>
                    <span className="grid size-10 shrink-0 place-items-center">
                      <ChevronRight className="size-5 text-muted-foreground transition-transform duration-200 ease-out-soft group-hover:translate-x-0.5 motion-reduce:transform-none" strokeWidth={1.75} aria-hidden />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Reveal>
        ) : null}
      </AnimatePresence>
    </section>
  );
}

/** Aparece y se va abriendo su lugar: al cambiar de mes puede haber páginas en uno y no en el otro. */
function Pager({ page, pages, onChange }: { page: number; pages: number; onChange: (page: number) => void }) {
  return (
    <AnimatePresence initial={false}>
      {pages > 1 ? (
        <Reveal key="paginas" className={TO_EDGE}>
          <Pagination page={page} pages={pages} onChange={onChange} className="pb-1 pt-3" />
        </Reveal>
      ) : null}
    </AnimatePresence>
  );
}

function PanelTitle({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-2 flex min-h-10 items-center justify-between gap-3">
      <h2 id={id} className="text-title-2 font-medium">
        {title}
      </h2>
      {children}
    </div>
  );
}

/** Dos toques: el primero dice cuánto se va a cobrar. */
function CollectAll({ count, amount, onCollect }: { count: number; amount: string; onCollect: () => void }) {
  const [armedAt, setArmedAt] = useState<number | null>(null);
  useEffect(() => {
    if (armedAt === null) return;
    const timer = window.setTimeout(() => setArmedAt(null), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [armedAt]);
  const armed = armedAt !== null;
  return (
    <Button
      type="button"
      size="sm"
      className={cn(armed ? "rounded-full bg-[var(--brand)] text-white hover:bg-[var(--brand)] pressed:opacity-90" : SOFT, "px-4 tabular-nums")}
      onKeyDown={(e) => e.repeat && e.preventDefault()}
      onBlur={() => setArmedAt(null)}
      onClick={() => {
        if (armedAt === null) setArmedAt(Date.now());
        else if (Date.now() - armedAt > 400) {
          setArmedAt(null);
          onCollect();
        }
      }}
    >
      <span key={String(armed)} className="home-swap" style={{ "--from": armed ? "0.75rem" : "-0.75rem" } as CSSProperties}>
        {armed ? T.collectAllConfirm(count, amount) : T.collectAll}
      </span>
    </Button>
  );
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const DEPOSIT_MS = 15 * 60_000;

/** Reserva que espera la seña: cuánto le queda antes de que se cancele sola. */
function AwaitingRow({
  row,
  now,
  tz,
  price,
  onOpen,
}: {
  row: AwaitingDeposit;
  now: Date;
  tz: string;
  price: (n: number) => string;
  onOpen: (appointmentId: string, origin: HTMLElement) => void;
}) {
  // Recién en el navegador: el reloj del servidor ya es viejo cuando llega la página.
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setLeft(new Date(row.expiresAt).getTime() - Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [row.expiresAt]);
  const running = left !== null && left > 0;
  return (
    <div className="group mb-2 flex items-center gap-3 rounded-[1.25rem] bg-[#f3f3f5] p-2.5 sm:gap-3.5 sm:pl-3">
      <span className="relative grid size-11 shrink-0 place-items-center">
        <PatientAvatar patient={row.patient} className={running ? "size-[2.125rem]" : undefined} />
        {running ? <Countdown ms={DEPOSIT_MS} elapsed={DEPOSIT_MS - left} /> : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-callout font-medium">
          <PatientName patient={row.patient} />
        </span>
        <span className="block truncate text-subheadline tabular-nums text-muted-foreground">
          {T.deposit(price(row.deposit))}
          <span className="max-sm:hidden">
            {" "}
            {T.ofTotal(price(row.price))} · {paymentWhen(new Date(row.startsAt), now, tz)}
          </span>
        </span>
      </span>
      {running ? <span className="text-subheadline tabular-nums text-muted-foreground max-sm:hidden">{T.expiresIn(clock(left))}</span> : null}
      <Button
        type="button"
        className="shrink-0 rounded-full bg-white px-4 text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.08)] hover:bg-white hover:shadow-[0_3px_10px_-2px_rgb(0_0_0/0.14)] pressed:bg-[#fafafa]"
        onClick={(e) => onOpen(row.appointmentId, e.currentTarget)}
      >
        <span className="sm:hidden">{running ? clock(left) : PAYMENT_TEXT.kind.DEPOSIT}</span>
        <span className="max-sm:hidden">{T.registerDeposit}</span>
      </Button>
    </div>
  );
}

export function CollectedPanel({
  month,
  query,
  days,
  page,
  pages,
  onPage,
  empty,
  wide,
  currency,
  className,
}: {
  month: string;
  query: string;
  days: readonly CollectedDay[];
  page: number;
  pages: number;
  onPage: (page: number) => void;
  empty: string;
  /** Sin nada por cobrar al lado: los días van en dos columnas. */
  wide: boolean;
  currency: string;
  className?: string;
}) {
  return (
    <section aria-labelledby="cobrado" className={cn(PANEL, "home-enter", className)} style={order(3)}>
      <PanelTitle id="cobrado" title={T.collected} />
      <PageSlide at={[month, page]} scope={query} className={EDGE} pageClassName={INSET}>
        {days.length === 0 ? <p className="py-3 text-callout text-muted-foreground">{empty}</p> : null}
        <div className={cn(wide && "gap-x-14 xl:columns-2")}>
          {days.map((day) => (
            <section key={day.key} className="mb-4 break-inside-avoid last:mb-0">
              <h3 className="flex items-baseline justify-between text-subheadline font-medium text-muted-foreground">
                {day.label}
                {day.total === null ? null : <span className="font-normal tabular-nums">{formatPrice(day.total, currency)}</span>}
              </h3>
              <ul>
                {day.rows.map((p) => (
                  <li key={p.id} className={ROW}>
                    <PatientAvatar patient={p.patient} className="size-10" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-callout font-medium">
                        <PatientName patient={p.patient} />
                      </span>
                      <span className="block truncate text-subheadline text-muted-foreground">{p.service}</span>
                    </span>
                    {p.provider === "mercadopago" ? (
                      <span title={PAYMENT_TEXT.provider(p.provider)} className="text-[var(--brand)]">
                        <Zap className="size-4" strokeWidth={2} aria-hidden />
                        <span className="sr-only">{PAYMENT_TEXT.provider(p.provider)}</span>
                      </span>
                    ) : null}
                    <span className="text-callout font-medium tabular-nums">{formatPrice(p.amount, currency)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </PageSlide>
      <Pager page={page} pages={pages} onChange={onPage} />
    </section>
  );
}
