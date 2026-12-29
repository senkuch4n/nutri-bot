"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { m } from "motion/react";
import { formatPlanKcal } from "@nutri-bot/core";
import { prefersReducedMotion } from "@/lib/soft-focus";
import { MacrosLine } from "@/components/template-editor/macros-line";
import { useOpenHeight } from "@/components/template-editor/use-open-height";
import { cn } from "@/lib/utils";
import type { PlanGlance } from "./plan-glance";

/** Lo que se come, comida por comida (o los siete días). */
export function PlanColumns({ columns, className }: { columns: PlanGlance["columns"]; className?: string }) {
  if (columns.length === 0) return null;
  const hasFoods = columns.some((column) => column.foods.length > 0);
  return (
    <ul
      className={cn(
        "grid grid-cols-2 gap-x-6 gap-y-5",
        hasFoods ? "sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]" : "sm:grid-cols-[repeat(auto-fit,minmax(6rem,1fr))]",
        className,
      )}
    >
      {columns.map((column) => (
        <li key={column.key} className="min-w-0">
          <p className="text-subheadline text-foreground/75">{column.label}</p>
          {column.kcal ? <p className="text-headline tabular-nums">{column.kcal}</p> : null}
          {column.foods.length > 0 ? (
            <ul className="mt-2 space-y-1.5 text-callout text-foreground/80">
              {column.foods.map((food, i) => (
                <li key={i} className="text-balance break-words">{food}</li>
              ))}
            </ul>
          ) : column.kcal ? null : <p className="text-callout text-foreground/75">Sin cargar</p>}
        </li>
      ))}
    </ul>
  );
}

/** Un plan que no es el principal: se despliega ahí mismo para compararlo, y se entra solo para editarlo. */
export function PlanRowItem({ href, title, meta, notes, glance }: {
  href: string;
  title: string;
  /** Estado y fecha. */
  meta: ReactNode;
  notes: string | null;
  glance: PlanGlance | null;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLLIElement>(null);
  const height = useOpenHeight();
  return (
    <li ref={ref} className={cn("scroll-mb-6 scroll-mt-24 rounded-[1.5rem] transition-colors duration-200", open ? "bg-secondary/60" : "hover:bg-overlay-hover")}>
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="press-none flex w-full items-center gap-4 rounded-[1.5rem] px-5 py-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-8"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-headline [overflow-wrap:anywhere]">{title}</span>
            <span className="mt-0.5 block text-callout font-normal text-muted-foreground">{meta}</span>
          </span>
          {glance && glance.kcal !== null ? (
            <span className="shrink-0 text-right tabular-nums">
              <span className="block text-title-3 font-semibold">{formatPlanKcal(glance.kcal)}</span>
              <span className="block text-subheadline font-normal text-muted-foreground">{glance.unit}</span>
            </span>
          ) : (
            <span className="shrink-0 text-callout font-normal text-muted-foreground">Sin kcal</span>
          )}
          <ChevronDown aria-hidden strokeWidth={1.75} className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-release ease-out-soft motion-reduce:transition-none", open && "rotate-180")} />
        </button>
      </h3>
      <m.div
        id={id}
        inert={!open}
        initial={false}
        animate={open ? height.open : height.shut}
        transition={height.transition}
        onAnimationComplete={() => {
          // Abajo de todo, lo que se abrió quedaría fuera de la vista.
          if (open) ref.current?.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
        }}
      >
        <div className="px-5 pb-5 pt-1 sm:px-8 sm:pb-7">
          {notes ? <p className="mb-4 line-clamp-3 max-w-[28rem] whitespace-pre-line text-pretty text-callout text-foreground/80">{notes}</p> : null}
          <MacrosLine of={glance} />
          <PlanColumns columns={glance?.columns ?? []} className="mt-5" />
          <Link
            href={href}
            aria-label={`Abrir ${title}`}
            className="press-sm mt-6 inline-flex min-h-10 items-center rounded-full bg-foreground px-5 text-callout font-medium text-background hover:bg-foreground/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring max-md:min-h-11"
          >
            Abrir plan
          </Link>
        </div>
      </m.div>
    </li>
  );
}
