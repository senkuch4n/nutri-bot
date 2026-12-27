"use client";

import Link from "next/link";
import * as Tabs from "@radix-ui/react-tabs";
import { ChevronLeft } from "lucide-react";
import { LayoutGroup, m } from "motion/react";
import {
  PLAN_IMPORT_TEXT, WEEKDAY_LABELS, describePlanColumn, describePlanShape, formatPlanKcal, planFigure, planPeak, planTrack,
  type PlanDayShape, type PlanMealShape, type PlanShape, type Weekday,
} from "@nutri-bot/core";
import { TemplateMenu } from "@/app/(panel)/plantillas/[id]/template-menu";
import { TEMPLATES_BAND, TEMPLATE_HERO } from "@/app/(panel)/plantillas/templates-frame";
import { AnimatedNumber } from "@/components/animated-number";
import { BrandSurface } from "@/components/brand-surface";
import { MACROS, PlanColumn, columnWidth } from "@/components/plan-shape/plan-columns";
import { cn } from "@/components/ui";
import { springs } from "@/lib/motion";

/** Una comida y un día abundantes: sin nada más alto, miden el riel, y un plan liviano se ve liviano. */
const TALL_MEAL = 800;
const TALL_DAY = 1650;

/**
 * La franja con una plantilla abierta: su nombre, sus kcal y una columna por comida (o por día, en una semana). Las columnas son
 * pestañas (Tabs.Root es de quien la usa) y la elegida abre el piso: lo que está debajo es lo suyo.
 */
export function TemplateBand({
  template: { id, title, notes, draft },
  shape,
  day,
  mealId,
  onAddMeal,
}: {
  template: { id: string; title: string; notes: string | null; draft: boolean };
  shape: PlanShape;
  /** En una semana, el día elegido; null es la semana entera. */
  day: Weekday | null;
  mealId: string | null;
  onAddMeal: () => void;
}) {
  const figure = planFigure(shape, day);
  const text = `${draft && shape.kcal === null ? `${PLAN_IMPORT_TEXT.draftChip}, ${figure.text.toLowerCase()}` : figure.text}${figure.partial ? ", suma parcial" : ""}`;
  // Los números ruedan al cambiar de día; al editar una cantidad siguen a la mano.
  const of = `${id}-${day}`;

  return (
    <section aria-label={title}>
      <BrandSurface className={cn(TEMPLATES_BAND, TEMPLATE_HERO, "[--ground:#f6f5f8] lg:[--ground:hsl(var(--background))]")}>
        <div className="flex min-w-0 flex-col lg:pb-6">
          <div className="-mx-2 flex items-center justify-between lg:mr-0">
            <Link
              href="/plantillas"
              className="press-none inline-flex h-11 items-center gap-1 rounded-full pl-2 pr-3.5 text-body-lg font-medium hover:bg-overlay-hover pressed:bg-overlay-pressed"
            >
              <ChevronLeft className="size-[1.125rem]" strokeWidth={1.75} aria-hidden />
              Plantillas
            </Link>
            <TemplateMenu id={id} title={title} notes={notes} onAddMeal={onAddMeal} />
          </div>
          <h1 className="mt-1 text-balance text-title-1 font-medium [overflow-wrap:anywhere] lg:mt-3 lg:text-[2rem] lg:leading-9 lg:tracking-[-0.024em]">{title}</h1>
          <p className="sr-only">{describePlanShape(shape)}</p>
          <p className="mt-4 leading-5 text-foreground/80 lg:mt-auto">
            {figure.kcal === null ? null : (
              <strong className="-ml-[0.04em] block text-[4.5rem] font-medium leading-[0.98] tracking-[-0.05em] text-foreground tabular-nums lg:text-[5.5rem] lg:max-[1240px]:text-[4rem]">
                <AnimatedNumber value={figure.kcal} of={of} digits={0} />
              </strong>
            )}
            {text}
          </p>
          {figure.macros ? (
            <dl className="mt-4 flex gap-6 lg:mt-5 lg:max-[1240px]:gap-3">
              {MACROS.map(({ key, label, color }) => (
                <div key={key}>
                  <dt className="flex items-center gap-1.5 text-subheadline text-foreground/80">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.2)] [forced-color-adjust:none]" style={{ background: color }} />
                    {label}
                  </dt>
                  <dd className="mt-0.5 whitespace-nowrap text-title-3 font-medium tabular-nums">
                    <AnimatedNumber value={figure.macros![key]} of={of} digits={0} />
                    <span className="text-callout text-foreground/80"> g</span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        {!shape.weekly && shape.days[0]!.meals.length === 0 ? <NoColumns /> : <Columns shape={shape} selected={shape.weekly ? day : mealId} />}
      </BrandSurface>
    </section>
  );
}

interface Column {
  id: string;
  name: string;
  short: string;
  column: PlanDayShape | PlanMealShape;
}

function columnsOf(shape: PlanShape): Column[] {
  if (!shape.weekly) return shape.days[0]!.meals.map((column) => ({ id: column.id, name: column.name, short: column.name, column }));
  return shape.days.map((column) => {
    const { long, short } = WEEKDAY_LABELS[column.weekday!];
    return { id: column.weekday!, name: long, short, column };
  });
}

function Columns({ shape, selected }: { shape: PlanShape; selected: string | null }) {
  const columns = columnsOf(shape);
  const max = planTrack(columns.map(({ column }) => planPeak(column)), shape.weekly ? TALL_DAY : TALL_MEAL);
  const few = columns.length <= 3;
  const many = columns.length > 5;

  return (
    <LayoutGroup id="template-columns">
      <Tabs.List
        aria-label={shape.weekly ? "Días de la semana" : "Comidas del día"}
        className={cn(
          "relative mt-5 flex h-60 min-w-0 gap-2 [--r:1rem] lg:mt-0 lg:h-auto lg:gap-2.5 lg:pt-1 lg:[--r:1.375rem] lg:max-[1240px]:gap-1.5",
          many && "max-sm:gap-1.5",
        )}
      >
        {columns.map(({ id, name, short, column }, i) => {
          const chosen = id === selected;
          const range = "range" in column ? column.range : null;
          const figure =
            column.kcal === null ? null : range && few ? `${formatPlanKcal(range.min)} a ${formatPlanKcal(range.max)}` : formatPlanKcal(column.kcal);
          return (
            <Tabs.Trigger
              key={id}
              value={id}
              aria-label={describePlanColumn(name, column)}
              className={cn(
                "press relative flex min-w-0 origin-bottom flex-col rounded-[var(--r)] text-center focus-visible:outline-offset-[3px]",
                chosen ? "[--rail:rgb(255_255_255/0.9)]" : "[--rail:rgb(255_255_255/0.62)] hover:[--rail:rgb(255_255_255/0.78)]",
              )}
              style={{ flex: `${columnWidth(column)} 1 0` }}
            >
              {chosen ? (
                <m.span
                  layoutId="ground"
                  aria-hidden
                  transition={springs.standard}
                  // El piso se abre bajo la elegida: es el mismo fondo de lo que está debajo.
                  className={cn(
                    "absolute -inset-x-1.5 bottom-0 h-9 bg-[var(--ground)] lg:h-[2.625rem]",
                    "before:absolute before:bottom-0 before:right-full before:size-4 before:bg-[radial-gradient(circle_at_0_0,transparent_0.96875rem,var(--ground)_1rem)] before:content-['']",
                    "after:absolute after:bottom-0 after:left-full after:size-4 after:bg-[radial-gradient(circle_at_100%_0,transparent_0.96875rem,var(--ground)_1rem)] after:content-['']",
                    // En pantallas angostas la primera y la última están contra la esquina de la franja: de ese lado no entra la curva.
                    i === 0 && "max-lg:before:hidden",
                    i === columns.length - 1 && "max-lg:after:hidden",
                  )}
                  style={{ borderTopLeftRadius: 16, borderTopRightRadius: 16 }}
                />
              ) : null}
              <PlanColumn column={column} max={max} figure={figure} dense={shape.weekly} says={chosen} />
              <span
                className={cn(
                  "relative -mx-0.5 block truncate pb-3 pt-2.5 text-footnote lg:-mx-1.5 lg:text-body lg:max-[1240px]:text-subheadline",
                  many && !shape.weekly && "max-sm:text-caption max-sm:tracking-[-0.01em]",
                  chosen ? "!font-semibold text-foreground" : "text-foreground/80",
                )}
              >
                {short}
              </span>
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
    </LayoutGroup>
  );
}

/** Todavía no hay día: dónde se va a levantar. */
function NoColumns() {
  return (
    <div aria-hidden className="mt-5 flex h-60 gap-2 pb-5 [--r:1rem] lg:mt-0 lg:h-auto lg:gap-2.5 lg:pt-1 lg:[--r:1.375rem]">
      {[1, 0.8, 0.6, 0.4, 0.2].map((opacity) => (
        <span key={opacity} className="flex-1 rounded-[var(--r)] bg-white/[0.62]" style={{ opacity }} />
      ))}
    </div>
  );
}
