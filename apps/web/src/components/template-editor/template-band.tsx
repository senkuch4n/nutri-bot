"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PLAN_IMPORT_TEXT, describePlanShape, planFigure, type PlanShape, type Weekday } from "@nutri-bot/core";
import { TemplateMenu } from "@/app/(panel)/plantillas/[id]/template-menu";
import { TEMPLATES_BAND, TEMPLATE_HERO } from "@/app/(panel)/plantillas/templates-frame";
import { BrandSurface } from "@/components/brand-surface";
import { MACROS } from "@/components/plan-shape/plan-columns";
import { cn } from "@/components/ui";
import { EnteringNumber } from "./energy-motion";
import { HeroColumns } from "./hero-columns";

/**
 * La franja con una plantilla abierta: su nombre, sus kcal y una columna por comida (o por día, en una semana). La elegida abre el
 * piso: lo que está debajo es lo suyo.
 */
export function TemplateBand({
  template: { id, title, notes, draft },
  shape,
  day,
  mealId,
  onSelect,
  onAddMeal,
}: {
  template: { id: string; title: string; notes: string | null; draft: boolean };
  shape: PlanShape;
  /** En una semana, el día elegido; null es la semana entera. */
  day: Weekday | null;
  mealId: string | null;
  /** Una comida, o un día en una semana. `live`: mientras se arrastra. */
  onSelect: (id: string, live: boolean) => void;
  onAddMeal: () => void;
}) {
  const figure = planFigure(shape, day);
  const text = `${draft && shape.kcal === null ? `${PLAN_IMPORT_TEXT.draftChip}, ${figure.text.toLowerCase()}` : figure.text}${figure.partial ? ", suma parcial" : ""}`;

  return (
    <section aria-label={title}>
      <BrandSurface className={cn(TEMPLATES_BAND, TEMPLATE_HERO, "[--ground:#f6f5f8] lg:[--ground:hsl(var(--background))]")}>
        <div className="flex min-w-0 flex-col lg:pb-6">
          <div className="-mx-2 flex items-center justify-between lg:mr-0">
            <Link
              href={`/plantillas?menu=${id}`}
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
                <EnteringNumber value={figure.kcal} />
              </strong>
            )}
            {text}
          </p>
          {figure.macros ? (
            <dl className="mt-4 flex gap-6 lg:mt-5 lg:max-[1240px]:gap-3">
              {MACROS.map(({ key: macro, label, color }) => (
                <div key={macro}>
                  <dt className="flex items-center gap-1.5 text-callout text-foreground/80 lg:max-[1240px]:text-footnote">
                    <span aria-hidden className="size-2.5 shrink-0 rounded-full shadow-[inset_0_0_0_0.5px_rgb(0_0_0/0.2)] [forced-color-adjust:none] lg:max-[1240px]:size-2" style={{ background: color }} />
                    {label}
                  </dt>
                  <dd className="mt-0.5 whitespace-nowrap text-title-3 font-medium tabular-nums">
                    <EnteringNumber value={figure.macros![macro]} />
                    <span className="text-callout font-normal text-foreground/80"> g</span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        {!shape.weekly && shape.days[0]!.meals.length === 0 ? (
          <NoColumns />
        ) : (
          <HeroColumns shape={shape} selected={shape.weekly ? day : mealId} onSelect={onSelect} />
        )}
      </BrandSurface>
    </section>
  );
}

/** Todavía no hay día: dónde se va a levantar. */
function NoColumns() {
  return (
    <div aria-hidden className="mt-5 flex h-60 gap-2 pb-5 [--r:1rem] lg:mt-0 lg:h-auto lg:gap-2.5 lg:pb-6 lg:pt-1 lg:[--r:1.375rem]">
      {[1, 0.8, 0.6, 0.4, 0.2].map((opacity) => (
        <span key={opacity} className="flex-1 rounded-[var(--r)] bg-white/[0.62]" style={{ opacity }} />
      ))}
    </div>
  );
}
