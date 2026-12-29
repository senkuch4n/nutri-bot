"use client";

import { useState, type CSSProperties, type Ref } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import {
  PAYMENT_MONTH_TEXT as T,
  formatPrice,
  monthName,
  monthTitle,
  paymentDifference,
  type PaymentMonthBaseline,
  type PaymentMonthTotals,
} from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { RollingText } from "@/components/rolling-text";
import { cn } from "@/lib/utils";

const order = (i: number) => ({ "--i": i }) as CSSProperties;
const FILL = "[transition-duration:560ms] ease-out-soft motion-reduce:transition-none";
const TAG = "inline-flex h-8 items-center rounded-full px-3.5 text-callout font-medium";

/** El mes como un recipiente: lo verde es lo cobrado y crece hasta ocuparlo entero cuando nadie debe. */
export function MonthVessel({
  totals,
  arriving,
  currency,
  amountRef,
}: {
  totals: PaymentMonthTotals;
  /** Lo cobrado que todavía no llegó al número. */
  arriving: number;
  currency: string;
  /** Adonde llega la plata al cobrar. */
  amountRef: Ref<HTMLSpanElement>;
}) {
  const [surface, setSurface] = useState<HTMLElement | null>(null);
  const { collected, owed, owedCount } = totals;
  const price = (n: number) => formatPrice(n, currency);
  const full = owed <= 0;
  const settled = full && collected > 0 && arriving === 0;
  return (
    <section
      ref={setSurface}
      aria-label={monthTitle(totals.key)}
      style={order(0)}
      className="home-enter mb-4 flex h-60 flex-col overflow-hidden rounded-[1.75rem] bg-[#f1f1f3] more-contrast:border more-contrast:border-input sm:h-[15.5rem] sm:flex-row"
    >
      {/* Con un mínimo a cada lado, el borde del verde nunca cruza un número. */}
      <div
        className={cn("relative isolate flex min-h-36 flex-col items-start p-5 transition-[flex-grow] sm:min-h-0 sm:min-w-fit sm:p-7", FILL)}
        style={{ flexGrow: full ? 1 : collected, flexBasis: 0 }}
      >
        <span aria-hidden className={cn("absolute inset-0 -z-10 transition-opacity", FILL, collected <= 0 && "opacity-0")}>
          <BrandSurface as="span" track={surface} className="block size-full rounded-[1.75rem]" style={{ background: "oklch(0.94 calc(0.032 * var(--brand-glow)) var(--brand-hue))" }} />
        </span>
        <span className={cn(TAG, "bg-white/65")}>{T.collected}</span>
        <span
          ref={amountRef}
          className="mt-auto text-[2.75rem] font-medium leading-[1.1] tracking-[-0.035em] tabular-nums sm:text-[3.75rem]"
        >
          <RollingText text={price(collected)} />
        </span>
        <span className="flex h-6 items-center gap-1.5 whitespace-nowrap text-callout text-foreground/65">
          {settled ? (
            <span className="home-swap inline-flex items-center gap-1.5 font-medium text-[var(--brand)]" style={{ "--from": "0.75rem" } as CSSProperties}>
              <Check className="size-4" strokeWidth={2.5} aria-hidden />
              {T.allPaid(monthName(totals.key))}
            </span>
          ) : owed > 0 ? (
            T.ofTotal(price(collected + arriving + owed))
          ) : null}
        </span>
      </div>
      <div
        className={cn(
          "flex shrink items-center justify-between overflow-hidden transition-[flex-grow,opacity] sm:flex-col sm:items-end",
          FILL,
          full ? "opacity-0" : "min-h-16 px-5 py-3 sm:min-h-0 sm:min-w-fit sm:p-7",
        )}
        style={{ flexGrow: full ? 0 : owed, flexBasis: 0 }}
        aria-hidden={full || undefined}
      >
        {full ? null : (
          <>
            <span className={cn(TAG, "bg-white/80")}>{T.owed}</span>
            <span className="flex flex-col items-end sm:mt-auto">
              <span className="text-title-2 font-medium tabular-nums tracking-[-0.02em] sm:text-[2rem] sm:leading-tight">
                <RollingText text={price(owed)} />
              </span>
              <span className="whitespace-nowrap text-callout text-muted-foreground sm:h-6">{T.appointments(owedCount)}</span>
            </span>
          </>
        )}
      </div>
    </section>
  );
}

/** Los últimos meses: cada barra lleva a su mes; al apuntarla, el texto de arriba dice cuánto fue. */
export function MonthsPanel({
  months,
  month,
  baseline,
  currency,
  hrefOf,
  currentBarRef,
  currentMonth,
  className,
}: {
  months: readonly PaymentMonthTotals[];
  month: string;
  currentMonth: string;
  baseline: PaymentMonthBaseline;
  currency: string;
  hrefOf: (key: string) => string;
  /** Adonde llega la plata si el cobro es de un mes anterior. */
  currentBarRef: Ref<HTMLAnchorElement>;
  className?: string;
}) {
  const [peek, setPeek] = useState<string | null>(null);
  const price = (n: number) => formatPrice(n, currency);
  const summary = (m: PaymentMonthTotals) =>
    m.owed > 0 ? `${price(m.collected)} · ${price(m.owed)} ${T.owed.toLowerCase()}` : price(m.collected);
  const peeked = peek === null || peek === month ? undefined : months.find((m) => m.key === peek);
  const collected = months.find((m) => m.key === month)?.collected ?? 0;
  /** Cero contra cero no dice nada. */
  const comparable = collected > 0 || baseline.collected > 0;
  const top = Math.max(1, ...months.map((m) => m.collected + m.owed));
  const height = (n: number) => (`${Math.max(7, (n / top) * 100)}%`);

  return (
    <section
      className={cn("home-enter flex h-60 flex-col rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-5 sm:h-[15.5rem] sm:p-6", className)}
      style={order(1)}
    >
      <p className="truncate text-title-3 font-normal text-muted-foreground">{peeked ? monthTitle(peeked.key) : comparable ? baseline.label : T.lastMonths}</p>
      <p className="truncate text-title-3 font-medium tabular-nums">
        {peeked ? summary(peeked) : comparable ? paymentDifference(collected, baseline.collected, currency) : null}
      </p>
      <ul className="mt-auto flex h-32 gap-2 pt-4 sm:gap-2.5" onPointerLeave={() => setPeek(null)}>
        {months.map((m, i) => {
          const active = m.key === month;
          const name = monthName(m.key);
          return (
            <li key={m.key} className="flex min-w-0 flex-1">
              <Link
                ref={m.key === currentMonth ? currentBarRef : undefined}
                href={hrefOf(m.key)}
                scroll={false}
                aria-current={active ? "page" : undefined}
                aria-label={`${monthTitle(m.key)}: ${summary(m)}`}
                onPointerEnter={(e) => e.pointerType === "mouse" && setPeek(m.key)}
                onFocus={() => setPeek(m.key)}
                onBlur={() => setPeek(null)}
                className="group/bar flex min-w-0 flex-1 flex-col items-center gap-1.5 rounded-[0.75rem] press-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                <span className="flex w-full flex-1 flex-col justify-end">
                  <span
                    className={cn("home-bar relative block w-full overflow-hidden rounded-[0.75rem] bg-[oklch(0.91_calc(0.03*var(--brand-glow))_var(--brand-hue))] transition-[height]", FILL)}
                    style={{ ...order(i), height: height(m.collected + m.owed) }}
                  >
                    <span
                      className={cn(
                        "absolute inset-x-0 bottom-0 rounded-[0.75rem] transition-[height,background-color]",
                        FILL,
                        active ? "bg-[var(--brand)]" : "bg-[oklch(0.76_calc(0.07*var(--brand-glow))_var(--brand-hue))] group-hover/bar:bg-[oklch(0.66_calc(0.09*var(--brand-glow))_var(--brand-hue))]",
                      )}
                      style={{ height: m.collected + m.owed > 0 ? `${(m.collected / (m.collected + m.owed)) * 100}%` : 0 }}
                    />
                  </span>
                </span>
                <span
                  className={cn(
                    "text-footnote first-letter:uppercase",
                    active ? "font-semibold text-[var(--brand)]" : "text-muted-foreground group-hover/bar:text-foreground",
                  )}
                >
                  {name.slice(0, 3)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
