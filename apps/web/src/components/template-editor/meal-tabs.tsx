"use client";

import type { ReactNode } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { LayoutGroup, m } from "motion/react";
import { PLAN_SHAPE_TEXT, describePlanColumn, formatPlanKcal, planPeak, type PlanMealShape } from "@nutri-bot/core";
import { ALCOHOL, MACROS } from "@/components/plan-shape/plan-columns";
import { cn } from "@/components/ui";
import { springs } from "@/lib/motion";

/**
 * Las comidas del día elegido en una semana. Las columnas de la franja son los días; estas se leen (nombre y kcal), con una línea
 * que dice de qué macros sale su energía.
 */
export function MealTabs({
  shapes,
  selected,
  onSelect,
  label,
  children,
}: {
  shapes: readonly PlanMealShape[];
  selected: string;
  onSelect: (id: string) => void;
  label: string;
  /** La comida elegida. */
  children: ReactNode;
}) {
  const max = Math.max(1, ...shapes.map(planPeak));
  return (
    <Tabs.Root value={selected} onValueChange={onSelect}>
      <LayoutGroup id="template-day-meals">
        <Tabs.List aria-label={label} className="mt-2 grid auto-cols-fr grid-flow-col rounded-[1.125rem] bg-[oklch(0.48_0.11_var(--brand-hue)/0.08)] p-0.5 more-contrast:outline more-contrast:outline-1 more-contrast:outline-input">
          {shapes.map((shape) => {
            const chosen = shape.id === selected;
            return (
              <Tabs.Trigger
                key={shape.id}
                value={shape.id}
                aria-label={describePlanColumn(shape.name, shape)}
                className={cn(
                  "press-none relative isolate min-w-0 rounded-2xl px-1 pb-2 pt-1.5 text-center sm:px-2",
                  !chosen && "hover:bg-overlay-hover",
                )}
              >
                {chosen ? (
                  <m.span layoutId="meal" aria-hidden transition={springs.indicator} className="absolute inset-0 -z-10 bg-background shadow-thumb" style={{ borderRadius: 16 }} />
                ) : null}
                <span className={cn("block truncate text-footnote sm:text-subheadline", chosen ? "font-semibold" : "font-medium")}>{shape.name}</span>
                <span className="block truncate text-footnote tabular-nums text-muted-foreground sm:text-subheadline">
                  {shape.kcal !== null ? formatPlanKcal(shape.kcal) : shape.empty ? "vacía" : PLAN_SHAPE_TEXT.noKcal}
                </span>
                <span aria-hidden className="mx-auto mt-1 flex h-1 overflow-hidden rounded-full" style={{ width: `${((shape.kcal ?? 0) / max) * 80}%` }}>
                  {shape.shares ? [...MACROS, { key: "alcohol" as const, color: ALCOHOL }].map(({ key, color }) => <span key={key} style={{ width: `${shape.shares![key] * 100}%`, background: color }} />) : null}
                </span>
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>
      </LayoutGroup>
      <Tabs.Content value={selected} tabIndex={-1} className="mt-6 outline-none">
        {children}
      </Tabs.Content>
    </Tabs.Root>
  );
}
