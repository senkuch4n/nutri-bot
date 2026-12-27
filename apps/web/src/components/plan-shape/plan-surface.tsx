import type { ReactNode } from "react";
import { PLAN_SHAPE_TEXT, describePlanShape, formatPlanKcal, planFigure, type PlanShape, type Weekday } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { cn } from "@/lib/utils";
import { SurfacePiles } from "./plan-piles";

/** La superficie de la marca con una plantilla encima: sus comidas apiladas, el nombre y las kcal. */
export function PlanSurface({
  tag,
  title,
  shape,
  action,
  open,
  className,
}: {
  /** El dato de arriba: cuándo se editó o cuántas comidas tiene. */
  tag: string;
  title: string;
  shape: PlanShape;
  action?: ReactNode;
  /** La plantilla abierta: es el título de la pantalla y, en una semana, las columnas eligen el día (null: la semana). */
  open?: { day: Weekday | null; onDay: (day: Weekday) => void };
  className?: string;
}) {
  const { kcal, text, partial } = planFigure(shape, open?.day ?? null);
  const Title = open ? "h1" : "h2";
  return (
    <section aria-label={title} className={cn("flex", className)}>
      <BrandSurface className="flex min-w-0 flex-1 flex-col rounded-[1.75rem] p-5 more-contrast:outline more-contrast:outline-1 more-contrast:outline-input forced-colors:border lg:p-6">
        <p className="flex min-h-8 items-center self-start rounded-full bg-white/85 px-3.5 text-callout font-medium">{tag}</p>
        <SurfacePiles shape={shape} open={open} className="mt-4 min-h-0 flex-1" />
        <Title className="mt-6 text-balance break-words text-title-1 font-medium lg:text-[2rem] lg:leading-9 lg:tracking-[-0.024em]">{title}</Title>
        <p className="sr-only">{describePlanShape(shape)}</p>
        {/* El número no se achica: con poco ancho baja de tamaño, y en el celular más angosto la acción pasa abajo. */}
        <div className={cn("mt-2.5 flex items-end justify-between gap-2 max-[359px]:flex-col max-[359px]:items-start", action && "min-h-11")}>
          <p aria-hidden className="text-body leading-5 text-foreground/80">
            {kcal === null ? null : (
              <strong className="-ml-[0.04em] block text-[3.5rem] font-medium leading-[0.98] tracking-[-0.05em] text-foreground tabular-nums min-[390px]:max-lg:text-[4rem] xl:text-[5rem]">
                {formatPlanKcal(kcal)}
              </strong>
            )}
            {text}
            {partial ? <span className="block">{PLAN_SHAPE_TEXT.partial}</span> : null}
          </p>
          {action}
        </div>
      </BrandSurface>
    </section>
  );
}
