"use client";

import type { ReactNode } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { LayoutGroup, m } from "motion/react";
import { PLAN_SHAPE_TEXT, describePlanColumn, planPeak, shortMealNames, type PlanMealShape } from "@nutri-bot/core";
import { cn } from "@/components/ui";
import { springs } from "@/lib/motion";
import { EnergyBar, RollingNumber } from "./energy-motion";

/**
 * Las comidas del día elegido en una semana. Las columnas de la franja son los días; estas se leen (nombre y kcal), con una barra que
 * dice cuánto pesa cada una y de qué macros sale su energía. Al cambiar de día no se reemplazan: van a sus valores nuevos.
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
  const measured = shapes.some(({ kcal }) => kcal !== null);
  const short = shortMealNames(shapes.map(({ name }) => name));
  return (
    <Tabs.Root value={selected} onValueChange={onSelect}>
      <LayoutGroup id="template-day-meals">
        <Tabs.List
          aria-label={label}
          className="grid auto-cols-fr grid-flow-col rounded-[1.25rem] bg-[oklch(0.48_0.11_var(--brand-hue)/0.08)] p-1 more-contrast:outline more-contrast:outline-1 more-contrast:outline-input"
        >
          {shapes.map((shape, i) => {
            const chosen = shape.id === selected;
            return (
              <Tabs.Trigger
                key={shape.id}
                value={shape.id}
                aria-label={describePlanColumn(shape.name, shape)}
                className={cn(
                  "press-none relative isolate flex min-w-0 flex-col rounded-2xl px-1 pb-2.5 pt-2 text-left sm:px-3.5",
                  !chosen && "hover:bg-overlay-hover",
                )}
              >
                {chosen ? (
                  <m.span layoutId="meal" aria-hidden transition={springs.indicator} className="absolute inset-0 -z-10 bg-background shadow-thumb" style={{ borderRadius: 16 }} />
                ) : null}
                <span className={cn("block text-balance hyphens-auto break-words [hyphenate-limit-chars:12_4_4] text-caption font-medium leading-4 sm:text-callout", !chosen && "text-foreground/75 more-contrast:text-foreground")}>
                  {short[i]}
                </span>
                <span className="mt-auto block pt-0.5 text-callout tabular-nums sm:text-body-lg sm:font-medium">
                  {shape.kcal !== null ? (
                    <RollingNumber value={shape.kcal} />
                  ) : (
                    <span className="text-footnote font-normal text-muted-foreground sm:text-callout">{shape.empty ? "vacía" : PLAN_SHAPE_TEXT.noKcal}</span>
                  )}
                </span>
                {measured ? <EnergyBar amount={(shape.kcal ?? 0) / max} shares={shape.shares} className="mt-1.5 h-1.5 sm:h-2" /> : null}
              </Tabs.Trigger>
            );
          })}
        </Tabs.List>
      </LayoutGroup>
      <Tabs.Content value={selected} tabIndex={-1} className="mt-5 outline-none">
        {children}
      </Tabs.Content>
    </Tabs.Root>
  );
}
