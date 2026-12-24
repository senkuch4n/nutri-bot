"use client";

import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { m } from "motion/react";
import { ChevronRight } from "lucide-react";
import { PATIENT_DIRECTORY_TEXT, type PatientStage } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { PatientStageFilter } from "./patient-filters";

const T = PATIENT_DIRECTORY_TEXT;
const countFormat = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

const RADIUS = "rounded-[1.5rem]";
const CARD = cn(
  "home-enter group relative block w-full text-left more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
  RADIUS,
);
const INTERACTIVE =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Los totales de Pacientes. Total, En proceso y De baja filtran la lista (el mismo filtro de «Filtros»): la
 *  nube de la marca está en la elegida y se desliza hasta la que se toca. Archivados lleva a su vista. */
export function PatientStageCards({
  counts,
  archivedCount,
  stage,
  onChange,
}: {
  counts: { total: number; inProgress: number; dropped: number };
  archivedCount: number;
  stage: PatientStageFilter;
  onChange: (stage: PatientStageFilter) => void;
}) {
  const filters: { value: "all" | PatientStage; label: string; count: number }[] = [
    { value: "all", label: T.cards.total, count: counts.total },
    { value: "in_progress", label: T.cards.inProgress, count: counts.inProgress },
    { value: "dropped", label: T.cards.dropped, count: counts.dropped },
  ];
  return (
    // Capas comunes a las cuatro (fondo gris 0, nube 10, texto 20): en el viaje la nube pasa por encima de los
    // fondos y por debajo de los números. Por eso el toque achica el texto y no la tarjeta, que haría su propia capa.
    <div role="group" aria-label={T.stageLegend} className="relative isolate mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {filters.map(({ value, label, count }, i) => {
        const selected = stage === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={selected}
            // Tocar la elegida vuelve a mostrar todos.
            onClick={() => onChange(selected ? "all" : value)}
            className={cn(CARD, INTERACTIVE)}
            style={order(i)}
          >
            <CardBackground interactive />
            {selected ? (
              <m.span layoutId="patient-stage" className="absolute inset-0 z-10" transition={springs.standard}>
                <BrandSurface as="span" className={cn("block size-full", RADIUS)} />
              </m.span>
            ) : null}
            <CardText label={label} count={count} selected={selected} />
          </button>
        );
      })}
      {archivedCount > 0 ? (
        <Link
          href="/pacientes?vista=archivadas"
          aria-label={T.openArchived(archivedCount)}
          className={cn(CARD, INTERACTIVE)}
          style={order(3)}
        >
          <CardBackground interactive />
          <CardText label={T.cards.archived} count={archivedCount}>
            <ChevronRight
              className="absolute right-5 top-5 size-4 text-muted-foreground transition-transform duration-200 ease-out-soft group-hover:translate-x-0.5 motion-reduce:transition-none"
              aria-hidden
            />
          </CardText>
        </Link>
      ) : (
        <div className={CARD} style={order(3)}>
          <CardBackground />
          <CardText label={T.cards.archived} count={archivedCount} />
        </div>
      )}
    </div>
  );
}

const order = (i: number) => ({ "--i": i }) as CSSProperties;

function CardBackground({ interactive = false }: { interactive?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn("absolute inset-0 bg-muted", RADIUS, interactive && "transition-colors duration-hover group-hover:bg-secondary")}
    />
  );
}

function CardText({ label, count, selected = false, children }: { label: string; count: number; selected?: boolean; children?: ReactNode }) {
  return (
    <span className="pointer-events-none relative z-20 block px-5 py-4 transition-transform duration-200 ease-out-soft group-active:scale-[0.97] motion-reduce:transform-none sm:px-6 sm:py-5">
      <span className={cn("block text-subheadline transition-colors duration-200", selected ? "text-foreground/75" : "text-muted-foreground")}>
        {label}
      </span>
      <span className="mt-1 block text-metric-md font-medium tabular-nums">{countFormat.format(count)}</span>
      {children}
    </span>
  );
}
