"use client";

import type { CSSProperties } from "react";
import { m } from "motion/react";
import { APPOINTMENT_LIST_TEXT, type AppointmentStatusFilter } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

const T = APPOINTMENT_LIST_TEXT;
const RADIUS = "rounded-[1.5rem]";
type CardStatus = keyof typeof T.cards;

/** Los totales del mes. Cada tarjeta filtra la lista por estado y la nube de la marca se desliza hasta la elegida,
 *  igual que en Pacientes (patient-stage-cards.tsx). «Sin cerrar» aparece solo si hay alguno, con un punto porque
 *  espera una acción. «No vino» y «Esperando seña» están en «Filtros». */
export function AppointmentStatusCards({
  counts,
  status,
  onChange,
}: {
  counts: Record<AppointmentStatusFilter, number>;
  status: AppointmentStatusFilter;
  onChange: (status: AppointmentStatusFilter) => void;
}) {
  const cards: CardStatus[] = ["all", "upcoming", "completed", "cancelled"];
  // Elegida se queda, aunque se cierre el último turno.
  if (counts.unclosed > 0 || status === "unclosed") cards.splice(2, 0, "unclosed");
  const five = cards.length === 5;
  return (
    // Capas comunes a todas (fondo gris 0, nube 10, texto 20): en el viaje la nube pasa por encima de los fondos y
    // por debajo de los números.
    <div
      role="group"
      aria-label={T.filterGroups.status}
      className={cn("relative isolate mb-8 grid grid-cols-2 gap-3", five ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-4")}
    >
      {cards.map((value, i) => {
        const selected = status === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={selected}
            // Tocar la elegida vuelve a mostrar todos.
            onClick={() => onChange(selected ? "all" : value)}
            className={cn(
              "home-enter group relative block w-full text-left more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
              "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              RADIUS,
              // Con cinco, la última completa su fila.
              five && i === 4 && "col-span-2 lg:col-span-1",
            )}
            style={{ "--i": i } as CSSProperties}
          >
            <span
              aria-hidden
              className={cn("absolute inset-0 bg-muted transition-colors duration-hover group-hover:bg-secondary", RADIUS)}
            />
            {selected ? (
              <m.span layoutId="appointment-status" className="absolute inset-0 z-10" transition={springs.standard}>
                <BrandSurface as="span" className={cn("block size-full", RADIUS)} />
              </m.span>
            ) : null}
            <span className="pointer-events-none relative z-20 block px-5 py-4 transition-transform duration-200 ease-out-soft group-active:scale-[0.97] motion-reduce:transform-none sm:px-6 sm:py-5">
              <span className={cn("block text-subheadline transition-colors duration-200", selected ? "text-foreground/75" : "text-muted-foreground")}>
                {T.cards[value]}
                {value === "unclosed" ? (
                  <span aria-hidden className="ml-2 inline-block size-1.5 rounded-full bg-[var(--brand)] align-middle" />
                ) : null}
              </span>
              <span className="mt-1 block text-metric-md font-medium tabular-nums">{counts[value]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
