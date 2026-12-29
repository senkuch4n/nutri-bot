"use client";

import { m } from "motion/react";
import { compareToTarget, formatTargetStatus, type Macros, type TargetStatus } from "@nutri-bot/core";
import type { PlanTargetView } from "@/components/weekly-menu/day-target-strip";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
/** La pista llega al 110 % del objetivo: la marca del 100 % queda a la vista. */
const TRACK = 1.1;
const CELLS = [
  { key: "kcal", label: "Energía", unit: "kcal" },
  { key: "protein", label: "Proteínas", unit: "g" },
  { key: "carbs", label: "Carbohidratos", unit: "g" },
  { key: "fat", label: "Grasas", unit: "g" },
] as const;

const TONE: Record<TargetStatus["kind"], string> = {
  ON_TARGET: "text-success",
  OVER: "text-warning",
  UNDER: "text-muted-foreground",
};

/** Lo que lleva el día contra lo que se prescribió en la consulta. Que se pase lo dice el texto; la barra se llena hasta el objetivo. */
export function PlanTarget({ totals, target }: { totals: Macros; target: PlanTargetView }) {
  return (
    <section aria-label="Contra el objetivo" className="mt-6 grid grid-cols-2 gap-x-8 gap-y-5 px-1 md:grid-cols-4">
      {CELLS.map(({ key, label, unit }) => {
        const [value, goal] = [totals[key], target[key]];
        const status = compareToTarget(value, goal);
        const said = status ? formatTargetStatus(status, unit) : null;
        const amounts = `${integer.format(value)} de ${integer.format(goal)} ${unit}`;
        return (
          <div key={key} className="min-w-0">
            <p className="text-subheadline text-muted-foreground">{label}</p>
            <p className="tabular-nums">
              <span className="text-headline">{integer.format(value)}</span>
              <span className="text-subheadline text-muted-foreground"> de {integer.format(goal)} {unit}</span>
            </p>
            <div
              role="meter"
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={goal}
              aria-valuenow={Math.min(Math.round(value), goal)}
              aria-valuetext={said ? `${amounts}, ${said.toLocaleLowerCase("es-AR")}` : amounts}
              className="relative mt-2 h-1.5 rounded-full bg-black/[0.06] forced-colors:border"
            >
              <m.div
                className="absolute inset-y-0 left-0 w-full rounded-full bg-[var(--brand)] forced-colors:bg-[Highlight]"
                style={{ originX: 0 }}
                initial={false}
                animate={{ scaleX: goal > 0 ? Math.min(value, goal) / (goal * TRACK) : 0 }}
                transition={springs.standard}
              />
              <span aria-hidden className="absolute -inset-y-0.5 w-0.5 rounded-full bg-foreground" style={{ left: `${100 / TRACK}%` }} />
            </div>
            {said ? <p className={cn("mt-1.5 text-subheadline font-medium tabular-nums", TONE[status!.kind])}>{said}</p> : null}
          </div>
        );
      })}
    </section>
  );
}
