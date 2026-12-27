"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Copy, Plus } from "lucide-react";
import {
  PLAN_IMPORT_TEXT, WEEKDAY_LABELS, computeWeeklyTotals, formatPlanKcal, planFigure,
  type Macros, type PlanShape, type TemplateImportHint,
} from "@nutri-bot/core";
import { addTemplateMealAction } from "@/app/(panel)/plantillas/actions";
import { TemplateMenu } from "@/app/(panel)/plantillas/[id]/template-menu";
import { TEMPLATES_GRID, TEMPLATES_SIDE, TEMPLATES_SURFACE } from "@/app/(panel)/plantillas/templates-frame";
import { copyDayAction } from "@/app/(panel)/weekly-menu-actions";
import { FoodCatalogProvider, type FoodOption } from "@/components/food-catalog";
import type { FoodMeasureView } from "@/components/food-measures/types";
import { useMenuDay, type MealView } from "@/components/meals-editor";
import { Modal } from "@/components/modal";
import { PlanSectionsEditor } from "@/components/plan-sections/plan-sections-editor";
import type { PlanSectionView } from "@/components/plan-sections/types";
import { PlanSurface } from "@/components/plan-shape/plan-surface";
import { RecipePickerSheet } from "@/components/recipe-picker/recipe-picker-sheet";
import { useOverflowEdges } from "@/components/shell/use-overflow-edges";
import { SubmitButton } from "@/components/submit-button";
import { TemplateReview } from "@/components/template-import/template-review";
import { Button, Field, Input, cn } from "@/components/ui";
import { CopyDayDialog } from "@/components/weekly-menu/copy-day-dialog";
import { DaySelector, type DaySelection } from "@/components/weekly-menu/day-selector";
import { copiedDayMessage } from "@/components/weekly-menu/labels";
import { useMenuUndo } from "@/components/weekly-menu/use-menu-undo";
import { QUIET_BUTTON, TemplateMeal } from "./template-meal";
import { TemplateWeek } from "./template-week";

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
/** Cada macro queda entero en su renglón: los espacios de adentro no cortan. */
const macrosText = (m: Macros) =>
  ([["Proteínas", m.protein], ["Carbohidratos", m.carbs], ["Grasas", m.fat], ["Fibra", m.fiber]] as const)
    .map(([name, grams]) => `${name}\u00a0${integer.format(grams)}\u00a0g`)
    .join(" · ");

export interface TemplateEditorProps {
  template: { id: string; title: string; notes: string | null; draft: boolean; imported: string | null; edited: string };
  shape: PlanShape;
  meals: MealView[];
  foods: FoodOption[];
  measures: Record<string, FoodMeasureView[]>;
  sections: PlanSectionView[];
  /** Avisos del importador (solo en un borrador). */
  hints: TemplateImportHint[];
  initialDay: DaySelection;
}

/**
 * La plantilla abierta. La superficie de la lista sigue en su lugar, ahora con esta plantilla; al lado se lee y se edita. Usa las
 * mismas acciones y piezas que el editor de un plan (components/meals-editor.tsx).
 */
export function TemplateEditor({ template, shape, meals, foods, measures, sections, hints, initialDay }: TemplateEditorProps) {
  const { id, title, notes, draft, imported, edited } = template;
  const weekly = computeWeeklyTotals(meals);
  const { selected, setSelected, goToMeal } = useMenuDay(initialDay, weekly.isWeekly);
  const day = weekly.isWeekly && selected !== "WEEK" ? selected : null;
  const showWeek = weekly.isWeekly && day === null;

  const { pending: copying, run } = useMenuUndo("template", id);
  const [copyVariant, setCopyVariant] = useState<"to-others" | "into-day" | null>(null);
  // Un solo buscador para todas las comidas; `picker` se conserva al cerrar, así el panel sale con su contenido.
  const [picker, setPicker] = useState<{ mealId: string; day: typeof day } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addingMeal, setAddingMeal] = useState(false);

  const sideRef = useRef<HTMLDivElement>(null);
  useOverflowEdges(sideRef);
  const { endRef, passed } = useSurfacePassed();

  const figure = planFigure(shape, day);
  const macros = showWeek ? weekly.weeklyAverage : weekly.days[day ?? "MON"].macros;
  const macrosOf = showWeek ? "Promedio de la semana: " : day ? `${WEEKDAY_LABELS[day].long}: ` : "";
  const mealCount = meals.length === 0 ? "Sin comidas" : `${meals.length} comida${meals.length === 1 ? "" : "s"}`;
  const dayLoaded = day !== null && weekly.loadedDays.includes(day);

  async function addMeal(formData: FormData) {
    await addTemplateMealAction(formData);
    setAddingMeal(false);
  }

  return (
    <FoodCatalogProvider foods={foods} measures={measures}>
      <header className="flex items-center gap-3 max-lg:sticky max-lg:top-14 max-lg:z-20 max-lg:-mx-6 max-lg:-mt-8 max-lg:mb-1 max-lg:h-14 max-lg:bg-[#f6f5f8] max-lg:px-6 lg:mb-4 lg:h-11">
        <Link
          href="/plantillas"
          className="-ml-2 inline-flex h-11 items-center gap-1 rounded-full pl-1.5 pr-4 text-body-lg font-medium press-none hover:bg-overlay-hover pressed:bg-overlay-pressed"
        >
          <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden />
          Plantillas
        </Link>
        {/* En pantallas angostas la superficie se va al scrollear: las kcal quedan acá. */}
        <p
          aria-hidden
          className={cn(
            "ml-auto text-callout tabular-nums text-muted-foreground transition-opacity duration-fade lg:invisible",
            (!passed || figure.kcal === null) && "opacity-0",
          )}
        >
          {figure.kcal === null ? null : `${day ? `${WEEKDAY_LABELS[day].short} ` : ""}${formatPlanKcal(figure.kcal)} kcal`}
        </p>
        <TemplateMenu id={id} title={title} notes={notes} />
      </header>

      <div className={TEMPLATES_GRID}>
        <PlanSurface
          tag={draft ? `${PLAN_IMPORT_TEXT.draftChip} · ${mealCount}` : mealCount}
          title={title}
          shape={shape}
          open={{ day, onDay: setSelected }}
          className={cn(TEMPLATES_SURFACE, meals.length > 0 && "max-lg:h-[32rem]")}
        />
        <div ref={endRef} aria-hidden className="lg:hidden" />

        <div ref={sideRef} className={TEMPLATES_SIDE}>
          <div className="max-w-[42rem]">
            {notes ? <p className="mb-1 whitespace-pre-line text-pretty text-body text-muted-foreground-vibrant [overflow-wrap:anywhere]">{notes}</p> : null}
            <div className="space-y-0.5 text-pretty text-callout tabular-nums text-muted-foreground">
              {shape.missing === "QUANTITIES" ? <p>{PLAN_IMPORT_TEXT.noQuantities("template")}</p> : null}
              {figure.kcal !== null && macros ? <p>{macrosOf + macrosText(macros)}</p> : null}
              <p>{[imported, edited].filter(Boolean).join(" · ")}</p>
            </div>

            {draft ? (
              <TemplateReview
                templateId={id}
                hints={hints}
                meals={meals.map((meal) => ({ id: meal.id, name: meal.name, mode: meal.mode }))}
                sections={sections.map((section) => ({ id: section.id, title: section.title }))}
              />
            ) : null}

            {/* #f6f5f8: el lienzo del panel, que en pantallas angostas es el fondo (sidebar-layout.css). El selector queda arriba al scrollear. Con ancho, copiar el día va en su renglón; sin ancho, abajo y sin quedarse pegado. */}
            {weekly.isWeekly ? (
              <div className="contents [@container_(min-width:38rem)]:sticky [@container_(min-width:38rem)]:top-28 [@container_(min-width:38rem)]:z-10 [@container_(min-width:38rem)]:-mx-3 [@container_(min-width:38rem)]:mt-4 [@container_(min-width:38rem)]:flex [@container_(min-width:38rem)]:items-center [@container_(min-width:38rem)]:justify-between [@container_(min-width:38rem)]:bg-[#f6f5f8] [@container_(min-width:38rem)]:px-3 [@container_(min-width:38rem)]:py-1 lg:[@container_(min-width:38rem)]:top-0 lg:[@container_(min-width:38rem)]:bg-background">
                <div className="sticky top-28 z-10 -mx-3 mt-4 bg-[#f6f5f8] px-3 py-1 lg:top-0 lg:bg-background [@container_(min-width:38rem)]:static [@container_(min-width:38rem)]:m-0 [@container_(min-width:38rem)]:p-0">
                  <DaySelector
                    value={selected}
                    onValueChange={setSelected}
                    loadedDays={weekly.loadedDays}
                    // El verde de la selección suave, y "Semana" con lugar para leerse entera en el celular.
                    className="grid-cols-[1.7fr_repeat(7,minmax(0,1fr))] gap-0 sm:grid sm:w-full sm:gap-0 [&>button]:min-w-0 [&>button]:rounded-full [&>button]:px-0 [@container_(min-width:30rem)]:-ml-3 [@container_(min-width:30rem)]:flex [@container_(min-width:30rem)]:w-auto [@container_(min-width:30rem)]:[&>button]:px-3 [&>button[data-state=on]]:bg-[var(--brand-soft)] [&>button[data-state=on]]:text-[var(--brand)]"
                  />
                </div>
                {dayLoaded ? (
                  <Button variant="ghost" loading={copying} onClick={() => setCopyVariant("to-others")} className={cn(QUIET_BUTTON, "mt-1 [@container_(min-width:38rem)]:-mr-2.5 [@container_(min-width:38rem)]:ml-0 [@container_(min-width:38rem)]:mt-0")}>
                    {copying ? null : <Copy aria-hidden />}
                    Copiar este día a…
                  </Button>
                ) : null}
              </div>
            ) : null}

            {day && !dayLoaded ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted py-3 pl-4 pr-3 max-lg:bg-background more-contrast:border more-contrast:border-input">
                <p>El {WEEKDAY_LABELS[day].lower} todavía no tiene comidas.</p>
                {weekly.loadedDays.length > 0 ? (
                  <Button variant="secondary" loading={copying} onClick={() => setCopyVariant("into-day")} className="h-11 rounded-full">
                    {copying ? null : <Copy aria-hidden />}
                    Copiar otro día acá
                  </Button>
                ) : null}
              </div>
            ) : null}

            {showWeek ? (
              <TemplateWeek meals={meals} shape={shape} onSelect={goToMeal} />
            ) : (
              <div className="mt-3">
                {meals.length === 0 ? (
                  <div className="py-5">
                    <h2 className="text-title-3 font-medium">Todavía no tiene comidas</h2>
                    <p className="mt-1 text-muted-foreground">Empezá por la primera del día, por ejemplo Desayuno.</p>
                  </div>
                ) : (
                  <div className="divide-y">
                    {meals.map((meal, index) => (
                      <TemplateMeal
                        key={meal.id}
                        templateId={id}
                        meal={meal}
                        day={day}
                        weekly={weekly.isWeekly}
                        isFirst={index === 0}
                        isLast={index === meals.length - 1}
                        onAddRecipe={() => {
                          setPicker({ mealId: meal.id, day });
                          setPickerOpen(true);
                        }}
                        onModeChanged={(mode) => {
                          // Una plantilla que se vuelve semanal abre en el lunes, no en "Semana".
                          if (!weekly.isWeekly && mode === "PER_DAY") setSelected("MON");
                        }}
                      />
                    ))}
                  </div>
                )}
                <Button variant="secondary" onClick={() => setAddingMeal(true)} className="mt-3 h-11 rounded-full">
                  <Plus aria-hidden />
                  Agregar comida
                </Button>
              </div>
            )}

            <div className="mt-11">
              <PlanSectionsEditor kind="template" ownerId={id} sections={sections} variant="plain" />
            </div>
          </div>
        </div>
      </div>

      <Modal open={addingMeal} onClose={() => setAddingMeal(false)} title="Agregar comida">
        {/* El diálogo va en un portal: no hereda el acento negro de la pantalla. */}
        <form action={addMeal} className="ink-accent space-y-4">
          <input type="hidden" name="templateId" value={id} />
          <Field label="Nombre">
            <Input name="name" required maxLength={60} autoComplete="off" placeholder="Ej: Desayuno" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAddingMeal(false)}>
              Cancelar
            </Button>
            <SubmitButton pendingLabel="Agregando…">Agregar</SubmitButton>
          </div>
        </form>
      </Modal>
      <RecipePickerSheet
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        kind="template"
        ownerId={id}
        meals={meals}
        mealId={picker?.mealId ?? null}
        focusDay={picker?.day ?? null}
        target={null}
      />
      {day ? (
        <CopyDayDialog
          open={copyVariant !== null}
          onOpenChange={(open) => {
            if (!open) setCopyVariant(null);
          }}
          variant={copyVariant ?? "to-others"}
          day={day}
          loadedDays={weekly.loadedDays}
          onConfirm={(from, to) => run(() => copyDayAction({ kind: "template", ownerId: id, from, to }), copiedDayMessage(from, to))}
        />
      ) : null}
    </FoodCatalogProvider>
  );
}

/** `passed`: la superficie ya quedó arriba de lo que se ve. `endRef` va justo debajo de ella. */
function useSurfacePassed() {
  const endRef = useRef<HTMLDivElement>(null);
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!endRef.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setPassed(!entry.isIntersecting && entry.boundingClientRect.top < window.innerHeight / 2);
    }, { rootMargin: "-112px 0px 0px" }); // lo que tapan la barra del panel y la de la plantilla
    observer.observe(endRef.current);
    return () => observer.disconnect();
  }, []);
  return { endRef, passed };
}
