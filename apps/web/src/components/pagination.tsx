"use client";

import type { ReactNode } from "react";
import { m } from "motion/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PAGINATION_TEXT as T, pageSlots } from "@nutri-bot/core";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

const SLOT = "relative flex size-9 shrink-0 items-center justify-center rounded-full sm:size-11";
const BUTTON = cn(
  SLOT,
  "touch-target press-sm text-callout tabular-nums transition-colors duration-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
);
const IDLE = "text-muted-foreground hover:bg-overlay-hover hover:text-foreground";

/** Páginas de una lista: un círculo por página. El de la actual lleva la nube de la marca y se desliza de un
 *  número al otro. Todos los lugares miden lo mismo, así que su posición es el número de lugar. */
export function Pagination({
  page,
  pages,
  onChange,
  className,
}: {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  className?: string;
}) {
  if (pages <= 1) return null;
  const slots = pageSlots(page, pages);
  return (
    <nav aria-label={T.label} className={cn("flex items-center justify-center", className)}>
      <Step label={T.previous} disabled={page === 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden />
      </Step>
      <div className="relative isolate flex">
        <m.span
          aria-hidden
          className={cn(SLOT, "absolute left-0 top-0 -z-10")}
          initial={false}
          animate={{ x: `${slots.indexOf(page) * 100}%` }}
          transition={springs.standard}
        >
          <span className="brand-surface block size-full rounded-full more-contrast:outline more-contrast:outline-1 more-contrast:outline-input">
            <span className="brand-cloud" />
          </span>
        </m.span>
        {slots.map((slot, i) =>
          slot === "gap" ? (
            <span key={`gap-${i}`} aria-hidden className={cn(SLOT, "text-muted-foreground")}>
              …
            </span>
          ) : (
            <button
              key={slot}
              type="button"
              aria-current={slot === page ? "page" : undefined}
              aria-label={T.page(slot)}
              onClick={() => slot !== page && onChange(slot)}
              className={cn(BUTTON, slot === page ? "font-medium text-foreground" : IDLE)}
            >
              {slot}
            </button>
          ),
        )}
      </div>
      <Step label={T.next} disabled={page === pages} onClick={() => onChange(page + 1)}>
        <ChevronRight className="size-5" strokeWidth={1.75} aria-hidden />
      </Step>
    </nav>
  );
}

/** `aria-disabled` y no `disabled`: al llegar a la última página el foco del teclado no se pierde. */
function Step({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={cn(BUTTON, disabled ? "cursor-default text-muted-foreground opacity-35" : IDLE)}
    >
      {children}
    </button>
  );
}
