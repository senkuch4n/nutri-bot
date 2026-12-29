"use client";

import { useState, type ReactNode, type Ref } from "react";
import { Check, ChevronDown } from "lucide-react";
import { PLAN_SHAPE_TEXT, formatPlanKcal, type PlanMealShape, type PlanMeasure, type PlanMissing } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { NumericText } from "@/components/numeric-text";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/primitives/dropdown-menu";
import { InlineText } from "@/components/template-editor/inline-text";
import { MacrosLine } from "@/components/template-editor/macros-line";
import { useDraft } from "@/components/template-editor/use-draft";
import { Button } from "@/components/ui";
import { updatePlanMetaAction } from "./actions";

export const PLAN_STATUS = { DRAFT: "Borrador", ACTIVE: "Activo", ARCHIVED: "Archivado" } as const;
export type PlanStatusKey = keyof typeof PLAN_STATUS;

export interface PlanAbout {
  id: string;
  title: string;
  notes: string | null;
  status: PlanStatusKey;
}

/** El nombre, las notas y el estado del plan, que van juntos en la misma action. `open`: vuelve al plan si quedó algo sin guardar. */
export function usePlanHeading({ id, title, notes, status }: PlanAbout, open: () => void) {
  const field = useDraft(`${id}/datos`, { title, notes: notes ?? "", status: status as string }, {
    // La misma regla que la action.
    problems: (value): Partial<{ title: string; notes: string; status: string }> =>
      value.title.length < 2 ? { title: "El título necesita al menos dos letras." } : {},
    send(value) {
      const form = new FormData();
      form.set("planId", id);
      for (const [name, text] of Object.entries(value)) form.set(name, text);
      return updatePlanMetaAction({ ok: false }, form);
    },
    lost(_value, fields, saved) {
      const names = { title: "el título", notes: "las notas", status: "el estado" };
      return `No se guardó ${fields.map((name) => names[name]).join(" ni ")} del plan «${saved.title}».`;
    },
    open,
  });
  return { title: field("title", { blank: true }), notes: field("notes", { blank: true }), status: field("status", { blank: false }) };
}

/** El plan de un vistazo y sus datos, que se cambian ahí mismo. Tocar una comida lleva a ella. */
export function PlanCloud({ ref, heading, patient, updated, measure, missing, about, fiber, meals, onMeal, saveNote }: {
  ref?: Ref<HTMLDivElement>;
  heading: ReturnType<typeof usePlanHeading>;
  /** "Bruno Cabrera, 33 años, 78,2 kg" */
  patient: string;
  /** "actualizado hoy" */
  updated: string;
  /** El día elegido, o el promedio de la semana. */
  measure: PlanMeasure;
  /** Por qué no hay kcal. */
  missing: PlanMissing | null;
  /** De qué son las kcal: "por día". */
  about: string;
  fiber: string | null;
  meals: readonly PlanMealShape[];
  onMeal: (id: string) => void;
  saveNote: ReactNode;
}) {
  return (
    <div ref={ref} className="plan-cloud">
      <BrandSurface className="rounded-[1.75rem] px-5 pb-4 pt-6 sm:px-8 sm:pb-5 sm:pt-8">
        <div className="grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <p className="mb-1 text-callout text-foreground/75">{patient}</p>
            <InlineText quiet label="Título del plan" maxLength={140} {...heading.title} className="text-title-1 font-semibold md:text-large-title md:font-semibold" />
            <div className="mt-2 max-w-[28rem]">
              <InlineText
                quiet
                multiline
                label="Notas generales"
                maxLength={4000}
                placeholder="Agregá una nota para tener en cuenta."
                {...heading.notes}
                className="text-body text-foreground/80"
              />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-callout text-foreground/75">
              <StatusMenu value={heading.status.value as PlanStatusKey} onChange={(status) => {
                heading.status.onChange(status);
                heading.status.onDone();
              }} />
              <span>{updated}</span>
              <span className="sm:hidden">{saveNote}</span>
            </div>
          </div>
          <div className="md:text-right">
            {measure.kcal === null ? (
              <p className="text-title-3 text-foreground/75">{PLAN_SHAPE_TEXT.missing[missing ?? "QUANTITIES"]}</p>
            ) : (
              <>
                <p className="font-semibold leading-none tracking-[-0.045em] tabular-nums">
                  <NumericText value={measure.kcal} text={formatPlanKcal(measure.kcal)} className="text-[3.5rem] md:text-[4rem]">
                    <span className="ml-1.5 text-title-3 font-medium tracking-tight">kcal</span>
                  </NumericText>
                </p>
                <p className="mt-2 text-callout text-foreground/75">{about}</p>
                <MacrosLine of={measure} className="mt-1 md:justify-end [&]:text-foreground/75" />
                {fiber ? <p className="mt-0.5 text-subheadline tabular-nums text-foreground/75">{fiber}</p> : null}
              </>
            )}
          </div>
        </div>
        {meals.length > 0 ? (
          <nav aria-label="Comidas del plan" className="-mx-5 mt-6 overflow-x-auto px-2 [scrollbar-width:none] sm:-mx-3.5 sm:mt-8 sm:px-0">
            <ul className="flex gap-1 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))]">
              {meals.map((meal) => (
                <li key={meal.id} className="min-w-[7.5rem] shrink-0">
                  <button
                    type="button"
                    onClick={() => onMeal(meal.id)}
                    className="press-sm w-full rounded-2xl px-3.5 py-2.5 text-left transition-colors duration-hover hover:bg-white/45 pressed:bg-white/70 focus-visible:-outline-offset-2"
                  >
                    <span className="block truncate text-subheadline text-foreground/75">{meal.name}</span>
                    <span className="block text-headline tabular-nums">
                      {meal.kcal === null ? <span className="font-normal text-foreground/75">Sin kcal</span> : (
                        <NumericText value={meal.kcal} text={formatPlanKcal(meal.kcal)}><span className="whitespace-pre"> kcal</span></NumericText>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </BrandSurface>
    </div>
  );
}

function StatusMenu({ value, onChange }: { value: PlanStatusKey; onChange: (status: PlanStatusKey) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Estado del plan: ${PLAN_STATUS[value]}`}
          className="rounded-full bg-white/75 px-3.5 font-medium text-foreground hover:bg-white pressed:bg-white/70 max-md:h-11"
        >
          {PLAN_STATUS[value]}
          <ChevronDown aria-hidden strokeWidth={2} className="!size-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {(Object.keys(PLAN_STATUS) as PlanStatusKey[]).map((status) => (
          <DropdownMenuItem key={status} aria-current={status === value || undefined} onSelect={() => status !== value && onChange(status)}>
            <span className="flex-1 pr-6">{PLAN_STATUS[status]}</span>
            {status === value ? <Check aria-hidden strokeWidth={2} /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
