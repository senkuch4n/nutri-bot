"use client";

import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, m, useIsPresent } from "motion/react";
import { ArrowLeft, ArrowRight, Plus } from "lucide-react";
import {
  PAYMENT_MONTH_TEXT as T,
  capitalizeFirst,
  collectedByDay,
  collectedPages,
  formatPrice,
  matchesPaymentQuery,
  monthName,
  monthTitle,
  newestAppointmentFirst,
  shiftMonthKey,
  type OwedAppointment,
} from "@nutri-bot/core";
import { SearchPill } from "@/components/search-pill";
import { Button } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { PaymentsScreen } from "./data";
import { useMoneyFlight } from "./money-flight";
import { MonthVessel, MonthsPanel } from "./payments-hero";
import { CollectedPanel, OwedPanel } from "./payments-lists";
import { RegisterPaymentDialog } from "./register-payment-dialog";
import { useCollections, type HeldCollection } from "./use-collections";

const NAV =
  "group relative inline-flex size-10 items-center justify-center rounded-full bg-secondary press-sm touch-target transition-colors duration-hover hover:bg-secondary/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const NUDGE = "size-4 transition-transform duration-200 ease-out-soft motion-reduce:transform-none";
/** Alto de una página de lo cobrado, en filas: parecido al de «Por cobrar», o al doble si va en dos columnas. */
const COLLECTED_PAGE = 10;
const COLLECTED_PAGE_WIDE = 16;

/**
 * Pagos: el mes es un recipiente donde lo verde es lo cobrado. «Cobrar» manda la plata de la fila al total; la fila
 * queda quieta en su lugar, con «Deshacer», y recién después pasa a lo cobrado de hoy.
 */
export function PaymentsClient({
  data: server,
  baseline,
  awaiting,
  payable,
  nowISO,
  todayKey,
  tz,
  currency,
}: PaymentsScreen & { nowISO: string; todayKey: string; tz: string; currency: string }) {
  const now = useMemo(() => new Date(nowISO), [nowISO]);
  const owedRef = useRef<HTMLElement>(null);
  const amountRef = useRef<HTMLSpanElement>(null);
  const currentBarRef = useRef<HTMLAnchorElement>(null);
  const { data, held, collect, undo, settle } = useCollections(server, () => {
    const panel = owedRef.current;
    if (!panel) return false;
    const pointer = window.matchMedia("(hover: hover)").matches && panel.matches(":hover");
    return pointer || panel.querySelector(":focus-visible") !== null;
  });
  const flight = useMoneyFlight();
  /** Lo que está en el aire: el total cambia recién cuando llega. */
  const [inFlight, setInFlight] = useState(0);
  const [query, setQuery] = useState("");
  const [collectedPage, setCollectedPage] = useState({ key: "", page: 1 });
  const [dialog, setDialog] = useState<{ appointmentId: string | null; origin: HTMLElement } | null>(null);

  const { month, currentMonth } = data;
  const isCurrent = month === currentMonth;
  const hrefOf = (key: string) => (key === currentMonth ? "/pagos" : `/pagos?mes=${key}`);

  // De qué lado entra el nombre del mes (nulo hasta el primer cambio).
  const [seen, setSeen] = useState<{ month: string; from: string | null }>({ month, from: null });
  if (seen.month !== month) setSeen({ month, from: month > seen.month ? "1.25rem" : "-1.25rem" });

  const months = data.months.map((t) => (t.key === currentMonth ? { ...t, collected: Math.max(0, t.collected - inFlight) } : t));
  const totals = months.find((t) => t.key === month)!;

  const heldHere = new Map(held.filter((h) => h.month === month).map((h) => [h.row.appointmentId, h]));
  const searching = query.trim() !== "";
  const matches = (row: Parameters<typeof matchesPaymentQuery>[0]) => matchesPaymentQuery(row, query);
  const owedRows = [...data.owed.filter((o) => !heldHere.has(o.appointmentId)), ...[...heldHere.values()].map((h) => h.row)]
    .sort(newestAppointmentFirst)
    .filter(matches);
  const awaitingRows = awaiting.filter(matches);
  const earlier = isCurrent && !searching ? data.months.filter((t) => t.key < month && t.owed > 0).reverse() : [];
  const showOwed = owedRows.length + awaitingRows.length + earlier.length > 0 || (searching && data.owed.length > 0);

  // En dos columnas, «Cobrado» cambia de ancho cuando aparece o se va «Por cobrar»: entra de nuevo, porque una página a
  // lo ancho y otra angosta no se pueden empujar sin encimarse. Apilado mide lo mismo y sigue siendo el de siempre.
  const [layout, setLayout] = useState({ showOwed, turn: 0 });
  if (layout.showOwed !== showOwed) setLayout({ showOwed, turn: layout.turn + (window.matchMedia("(min-width: 1280px)").matches ? 1 : 0) });

  // Mientras la fila sigue en «Por cobrar» con su «Deshacer», no se repite abajo.
  const heldPayments = new Set([...heldHere.values()].flatMap((h) => [`cobro-${h.row.appointmentId}`, h.paymentId ?? ""]));
  const days = collectedByDay(data.collected.filter((p) => !heldPayments.has(p.id) && matches(p)), tz, todayKey);
  const pages = collectedPages(days, showOwed ? COLLECTED_PAGE : COLLECTED_PAGE_WIDE);
  const listKey = `${month}|${query.trim()}`;
  const page = collectedPage.key === listKey ? Math.min(collectedPage.page, Math.max(1, pages.length)) : 1;

  function onCollect(rows: readonly OwedAppointment[], list: HTMLElement | null) {
    if (!collect(rows)) return;
    const amount = rows.reduce((sum, r) => sum + r.balance, 0);
    const sources = rows.flatMap((r) => {
      const id = CSS.escape(r.appointmentId);
      const cell = list?.querySelector(`[data-amount="${id}"]`);
      // En el celular el monto va en el segundo renglón: la plata sale del botón.
      const el = cell && cell.getClientRects().length > 0 ? cell : list?.querySelector(`[data-action="${id}"]`);
      return el ? [{ el, label: formatPrice(r.balance, currency) }] : [];
    });
    setInFlight((n) => n + amount);
    flight.launch(sources, isCurrent ? amountRef.current : currentBarRef.current, () => setInFlight((n) => n - amount));
  }

  return (
    <div className="ink-accent">
      <header className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="text-title-1 font-medium">{T.title}</h1>
        <nav aria-label="Mes" className="flex items-center gap-1">
          <Link href={hrefOf(shiftMonthKey(month, -1))} scroll={false} className={NAV} aria-label={`Mes anterior: ${monthTitle(shiftMonthKey(month, -1))}`} title="Mes anterior">
            <ArrowLeft className={cn(NUDGE, "group-hover:-translate-x-0.5 group-active:-translate-x-1")} aria-hidden />
          </Link>
          <h2 className="min-w-24 text-center text-callout font-medium tabular-nums sm:min-w-32" aria-live="polite">
            <span key={month} className={cn("inline-block", seen.from && "home-swap")} style={{ "--from": seen.from } as CSSProperties}>
              {month.slice(0, 4) === currentMonth.slice(0, 4) ? capitalizeFirst(monthName(month)) : monthTitle(month)}
            </span>
          </h2>
          {isCurrent ? (
            <span aria-hidden className={cn(NAV, "pointer-events-none opacity-35")}>
              <ArrowRight className={NUDGE} />
            </span>
          ) : (
            <Link href={hrefOf(shiftMonthKey(month, 1))} scroll={false} className={NAV} aria-label={`Mes siguiente: ${monthTitle(shiftMonthKey(month, 1))}`} title="Mes siguiente">
              <ArrowRight className={cn(NUDGE, "group-hover:translate-x-0.5 group-active:translate-x-1")} aria-hidden />
            </Link>
          )}
        </nav>
        <SearchPill value={query} onChange={setQuery} label={T.search} clearLabel={T.clearSearch} className="order-last w-full md:order-none md:ml-auto md:w-64" />
        <Button
          type="button"
          aria-label={T.register}
          className="rounded-full bg-foreground text-background hover:bg-foreground/85 pressed:bg-foreground/75 max-md:ml-auto max-sm:size-10 max-sm:p-0"
          onClick={(e) => setDialog({ appointmentId: null, origin: e.currentTarget })}
        >
          <Plus aria-hidden />
          <span className="max-sm:hidden">{T.register}</span>
        </Button>
      </header>

      {/* En el celular lo primero después del total es a quién cobrarle; los meses van más abajo. */}
      {/* Las filas se separan con el margen de cada panel, no con `gap`: así «Por cobrar» se cierra sin dejar un resto. Y sin
          ancla de scroll: el navegador la recalcula en medio de la animación y pega un salto. */}
      <div className="relative grid grid-cols-1 items-start gap-x-4 [overflow-anchor:none] xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <MonthVessel totals={totals} arriving={isCurrent ? inFlight : 0} currency={currency} amountRef={amountRef} />
        <MonthsPanel
          months={months}
          month={month}
          currentMonth={currentMonth}
          baseline={baseline}
          currency={currency}
          hrefOf={hrefOf}
          currentBarRef={currentBarRef}
          className="mb-4 max-xl:order-1"
        />
        <AnimatePresence initial={false}>
          {showOwed ? (
            <OwedSlot key="por-cobrar">
              <OwedPanel
                ref={owedRef}
                month={month}
                query={query.trim()}
                rows={owedRows}
                held={heldHere}
                awaiting={awaitingRows}
                earlier={earlier}
                total={data.owed.reduce((sum, o) => sum + o.balance, 0)}
                now={now}
                tz={tz}
                currency={currency}
                currentMonth={currentMonth}
                isCurrent={isCurrent}
                hrefOf={hrefOf}
                onCollect={onCollect}
                onUndo={(list: readonly HeldCollection[]) => undo(list)}
                onOpen={(appointmentId, origin) => setDialog({ appointmentId, origin })}
                onLeave={settle}
              />
            </OwedSlot>
          ) : null}
        </AnimatePresence>
        <CollectedPanel
          key={layout.turn}
          month={month}
          query={query.trim()}
          days={pages[page - 1] ?? []}
          page={page}
          pages={pages.length}
          onPage={(next) => setCollectedPage({ key: listKey, page: next })}
          empty={searching ? T.noMatches : T.nothingYet(monthName(month))}
          wide={!showOwed}
          currency={currency}
          className={cn("max-xl:order-1", !showOwed && "xl:col-span-2")}
        />
      </div>

      <RegisterPaymentDialog
        open={dialog !== null}
        origin={dialog?.origin ?? null}
        appointmentId={dialog?.appointmentId ?? null}
        payable={payable}
        now={now}
        tz={tz}
        currency={currency}
        onClose={() => setDialog(null)}
      />
      {flight.layer}
    </div>
  );
}

/** El lugar de «Por cobrar». Apilado, se abre y se cierra empujando lo de abajo; en dos columnas se desvanece donde
 *  estaba, porque «Cobrado» pasa a ocupar todo el ancho. */
function OwedSlot({ children }: { children: ReactNode }) {
  const present = useIsPresent();
  return (
    <m.div
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0, transition: { ...springs.standard, opacity: fades.fast } }}
      transition={springs.standard}
      inert={!present}
      className={cn("overflow-clip", !present && "xl:absolute xl:inset-x-0 xl:top-0 xl:z-10 xl:col-start-1 xl:row-start-2")}
    >
      <div className="pb-4">{children}</div>
    </m.div>
  );
}
