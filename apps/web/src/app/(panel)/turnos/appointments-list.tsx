"use client";

import type { CSSProperties } from "react";
import { Check } from "lucide-react";
import { APPOINTMENT_LIST_TEXT, type AppointmentDayGroup, type AppointmentListRow } from "@nutri-bot/core";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { Badge, cn } from "@/components/ui";
import { StatusPill } from "./appointment-status-pill";

const T = APPOINTMENT_LIST_TEXT;

/** Los turnos del mes por día: la fecha a la izquierda, una sola vez, y al lado una tarjeta por turno. */
export function AppointmentsList({
  days,
  intro,
  onOpen,
}: {
  days: AppointmentDayGroup[];
  /** Primera carga: los días entran escalonados después de las tarjetas de totales. */
  intro: boolean;
  onOpen: (id: string, origin: HTMLElement) => void;
}) {
  return (
    <div className="space-y-6">
      {days.map((day, i) => (
        <section
          key={day.dayKey}
          aria-labelledby={`dia-${day.dayKey}`}
          // `relative`: el texto oculto de la fecha es absoluto; sin esto se sale del panel y estira la página.
          className={cn("relative flex gap-3 sm:gap-5", intro && "home-enter")}
          style={{ "--i": Math.min(i + 5, 14) } as CSSProperties}
        >
          <h3 id={`dia-${day.dayKey}`} className="w-10 shrink-0 sm:w-12">
            <span className="sr-only">{day.label}</span>
            {/* Acompaña a los turnos de su día al desplazarse. */}
            <span aria-hidden className="sticky top-6 flex flex-col items-center gap-0.5 pt-2.5">
              <span className={cn("text-footnote", day.isToday ? "font-semibold text-[var(--brand)]" : "text-muted-foreground")}>
                {day.weekday}
              </span>
              <span
                className={cn(
                  "grid size-10 place-items-center rounded-full text-title-3 font-medium tabular-nums",
                  // Hoy, como en el calendario.
                  day.isToday && "bg-foreground text-background",
                )}
              >
                {day.day}
              </span>
            </span>
          </h3>
          <ul className="min-w-0 flex-1 space-y-2">
            {day.rows.map((row) => (
              <li key={row.id}>
                <AppointmentCard row={row} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** Un turno, con el lenguaje de la lista de Pacientes. Toda la tarjeta abre el detalle, que crece desde ella. */
function AppointmentCard({ row, onOpen }: { row: AppointmentListRow; onOpen: (id: string, origin: HTMLElement) => void }) {
  const detail = row.reason ? `${row.serviceName} · ${row.reason}` : row.serviceName;
  return (
    <button
      type="button"
      onClick={(e) => onOpen(row.id, e.currentTarget)}
      className={cn(
        "group flex w-full flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-border/70 bg-card px-4 py-3.5 text-left shadow-card press-sm sm:px-6 lg:flex-nowrap",
        "hover:bg-overlay-hover pressed:bg-overlay-pressed",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
      )}
    >
      <span className="flex w-full min-w-0 items-center gap-3 sm:gap-4 lg:w-auto lg:flex-1">
        <span className="w-11 shrink-0 text-callout font-medium tabular-nums">{row.timeLabel}</span>
        <AccountAvatar
          seed={row.patientId}
          initials={row.initials}
          className="size-10 shrink-0 transition-transform duration-300 ease-out-soft group-hover:scale-105 motion-reduce:transition-none"
        />
        <span className="min-w-0">
          <span className="flex items-center gap-2">
            <span className="truncate text-headline text-foreground">{row.patientLabel}</span>
            {row.patientArchived ? <Badge tone="neutral">{T.archived}</Badge> : null}
          </span>
          <span className="mt-0.5 block truncate text-footnote text-muted-foreground">{detail}</span>
        </span>
      </span>
      <span className="order-1 ml-auto shrink-0 text-right lg:order-none lg:ml-0 lg:w-44">
        <Payment row={row} />
      </span>
      {/* Ancho fijo: el precio queda en columna, y el estado contra el borde como en Pacientes. */}
      <span className="shrink-0 lg:w-32 lg:text-right">
        <StatusPill row={row} />
      </span>
    </button>
  );
}

/** Precio y, debajo, lo registrado como pagado. Sin tonos de advertencia: solo la tilde de lo cobrado lleva color. */
function Payment({ row }: { row: AppointmentListRow }) {
  if (row.payment.state === "free") return <span className="text-callout text-muted-foreground">{row.priceLabel}</span>;
  const paid = row.payment.state === "paid";
  return (
    <>
      <span className="block text-callout font-medium tabular-nums">{row.priceLabel}</span>
      <span className="mt-0.5 flex items-center justify-end gap-1 text-footnote tabular-nums text-muted-foreground">
        {paid ? <Check className="size-3.5 shrink-0 text-[var(--brand)]" strokeWidth={2.25} aria-hidden /> : null}
        {row.paymentText}
      </span>
    </>
  );
}
