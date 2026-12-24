"use client";

import type { CSSProperties } from "react";
import { m } from "motion/react";
import { PATIENT_DIRECTORY_TEXT } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { PatientStageFilter } from "./patient-filters";

const T = PATIENT_DIRECTORY_TEXT;
const countFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

const RADIUS = "rounded-[1.5rem]";
const CARD = cn(
  "home-enter group relative block w-full text-left more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
  RADIUS,
);

/** Los totales de Pacientes. Cada una filtra la lista (el mismo filtro de «Filtros»): la nube de la marca está
 *  en la elegida y se desliza hasta la que se toca. «Por completar» (contactos sin nombre) aparece solo si hay
 *  alguno, con un punto porque espera una acción. */
export function PatientStageCards({
  counts,
  unnamedCount,
  archivedCount,
  stage,
  onChange,
}: {
  counts: { total: number; inProgress: number; dropped: number };
  unnamedCount: number;
  archivedCount: number;
  stage: PatientStageFilter;
  onChange: (stage: PatientStageFilter) => void;
}) {
  const filters: { value: PatientStageFilter; label: string; count: number }[] = [
    { value: "all", label: T.cards.total, count: counts.total },
    { value: "in_progress", label: T.cards.inProgress, count: counts.inProgress },
    { value: "dropped", label: T.cards.dropped, count: counts.dropped },
    ...(unnamedCount > 0 ? [{ value: "unnamed" as const, label: T.cards.unnamed, count: unnamedCount }] : []),
    { value: "archived", label: T.cards.archived, count: archivedCount },
  ];
  const five = filters.length === 5;
  return (
    // Capas comunes a todas (fondo gris 0, nube 10, texto 20): en el viaje la nube pasa por encima de los
    // fondos y por debajo de los números. Por eso el toque achica el texto y no la tarjeta, que haría su propia capa.
    <div
      role="group"
      aria-label={T.stageLegend}
      data-stage-cards=""
      className={cn("relative isolate mb-6 grid grid-cols-2 gap-3", five ? "sm:grid-cols-3 lg:grid-cols-5" : "sm:grid-cols-4")}
    >
      {filters.map(({ value, label, count }, i) => {
        const selected = stage === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={selected}
            // Tocar la elegida vuelve a mostrar todos.
            onClick={() => onChange(selected ? "all" : value)}
            // Con cinco, la última completa su fila (2 columnas en el celular, 3 en pantallas medianas).
            className={cn(CARD, five && i === 4 && "col-span-2 lg:col-span-1")}
            style={order(i)}
          >
            <CardBackground />
            {selected ? (
              <m.span layoutId="patient-stage" className="absolute inset-0 z-10" transition={springs.standard}>
                <BrandSurface as="span" className={cn("block size-full", RADIUS)} />
              </m.span>
            ) : null}
            <CardText label={label} count={count} selected={selected} dot={value === "unnamed"} />
          </button>
        );
      })}
    </div>
  );
}

const order = (i: number) => ({ "--i": i }) as CSSProperties;

function CardBackground() {
  return (
    <span
      aria-hidden
      className={cn("absolute inset-0 bg-muted transition-colors duration-hover group-hover:bg-secondary", RADIUS)}
    />
  );
}

function CardText({
  label,
  count,
  selected = false,
  dot = false,
}: {
  label: string;
  count: number;
  selected?: boolean;
  dot?: boolean;
}) {
  return (
    <span className="pointer-events-none relative z-20 block px-5 py-4 transition-transform duration-200 ease-out-soft group-active:scale-[0.97] motion-reduce:transform-none sm:px-6 sm:py-5">
      <span className={cn("block text-subheadline transition-colors duration-200", selected ? "text-foreground/75" : "text-muted-foreground")}>
        {label}
        {dot ? <span aria-hidden className="ml-2 inline-block size-1.5 rounded-full bg-[var(--brand)] align-middle" /> : null}
      </span>
      <span className="mt-1 block text-metric-md font-medium tabular-nums">{countFormat.format(count)}</span>
    </span>
  );
}
