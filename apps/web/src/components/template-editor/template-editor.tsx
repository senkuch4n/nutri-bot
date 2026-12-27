"use client";

import { useEffect, useRef, useState } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { CalendarRange, Copy } from "lucide-react";
import { m } from "motion/react";
import {
  PLAN_IMPORT_TEXT, WEEKDAY_LABELS, computeWeeklyTotals, planFigure, type PlanShape, type TemplateImportHint, type Weekday,
} from "@nutri-bot/core";
import { templateMealShapes } from "@/app/(panel)/plantillas/template-view";
import { copyDayAction } from "@/app/(panel)/weekly-menu-actions";
import { FoodCatalogProvider, type FoodOption } from "@/components/food-catalog";
import type { FoodMeasureView } from "@/components/food-measures/types";
import { useMenuDay, type MealView } from "@/components/meals-editor";
import { PlanSectionsEditor } from "@/components/plan-sections/plan-sections-editor";
import type { PlanSectionView } from "@/components/plan-sections/types";
import { RecipePickerSheet } from "@/components/recipe-picker/recipe-picker-sheet";
import { TemplateReview } from "@/components/template-import/template-review";
import { Button, cn } from "@/components/ui";
import { CompactTotalsBar } from "@/components/weekly-menu/compact-totals-bar";
import { CopyDayDialog } from "@/components/weekly-menu/copy-day-dialog";
import type { DaySelection } from "@/components/weekly-menu/day-selector";
import { copiedDayMessage } from "@/components/weekly-menu/labels";
import { useMenuUndo } from "@/components/weekly-menu/use-menu-undo";
import { springs } from "@/lib/motion";
import { AddMealDialog } from "./add-meal-dialog";
import { QUIET_BUTTON } from "./add-to-meal";
import { MealTabs } from "./meal-tabs";
import { TemplateBand } from "./template-band";
import { TemplateMeal } from "./template-meal";
import { TemplateWeek } from "./template-week";

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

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
  /** ?comida= (el id); si no está entre las comidas, la primera. */
  initialMeal: string | null;
}

/**
 * La plantilla abierta: arriba la franja con sus columnas y abajo una sola comida, la elegida. Usa las mismas acciones y piezas que
 * el editor de un plan (components/meals-editor.tsx).
 */
export function TemplateEditor({ template, shape, meals, foods, measures, sections, hints, initialDay, initialMeal }: TemplateEditorProps) {
  const { id, notes, draft, imported, edited } = template;
  const weekly = computeWeeklyTotals(meals);
  const { selected, setSelected, goToMeal } = useMenuDay(initialDay, weekly.isWeekly);
  const day = weekly.isWeekly && selected !== "WEEK" ? selected : null;
  const showWeek = weekly.isWeekly && day === null;
  const { meal, from, pick, pickNext } = useMeal(meals, initialMeal);

  const { pending: copying, run } = useMenuUndo("template", id);
  const [copyVariant, setCopyVariant] = useState<"to-others" | "into-day" | null>(null);
  // Un solo buscador para todas las comidas; `picker` se conserva al cerrar, así el panel sale con su contenido.
  const [picker, setPicker] = useState<{ mealId: string; day: Weekday | null } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [addingMeal, setAddingMeal] = useState(false);
  const { endRef, passed } = useBandPassed();

  // Pasar de un día a la semana (y volver) saca de la pantalla lo que se tocó: el foco sigue a lo que llega en su lugar.
  const weekRef = useRef<HTMLElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    (showWeek ? weekRef.current : document.getElementById(`meal-${meal?.id}`))?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al pasar de una vista a la otra.
  }, [showWeek]);

  const figure = planFigure(shape, day);
  const shapes = templateMealShapes(meals, day ?? "MON");
  const dayLoaded = day !== null && weekly.loadedDays.includes(day);
  const fiber = figure.macros
    ? `Fibra: ${integer.format(figure.macros.fiber)} g ${day ? `el ${WEEKDAY_LABELS[day].lower}` : "por día"}`
    : null;

  const reading = meal ? (
    <m.div
      key={meal.id}
      // Llega del lado de su columna. La primera ya está puesta.
      initial={from === 0 ? false : { opacity: 0, x: from * 20 }}
      animate={{ opacity: 1, x: 0 }}
      transition={springs.quick}
    >
      <TemplateMeal
        templateId={id}
        meal={meal}
        shape={shapes.find((s) => s.id === meal.id)!}
        day={day}
        weekly={weekly.isWeekly}
        isFirst={meal === meals[0]}
        isLast={meal === meals.at(-1)}
        onAddRecipe={() => {
          setPicker({ mealId: meal.id, day });
          setPickerOpen(true);
        }}
        onModeChanged={(mode) => {
          // Una plantilla que se vuelve semanal abre en el lunes, no en la semana entera.
          if (!weekly.isWeekly && mode === "PER_DAY") setSelected("MON");
        }}
      />
    </m.div>
  ) : null;

  return (
    <FoodCatalogProvider foods={foods} measures={measures}>
      <Tabs.Root
        value={(weekly.isWeekly ? day : meal?.id) ?? ""}
        onValueChange={(value) => (weekly.isWeekly ? setSelected(value as Weekday) : pick(value))}
        // En la semana entera no hay ninguna elegida: pasar con el teclado por las columnas no la cambia.
        activationMode={showWeek ? "manual" : "automatic"}
      >
        <TemplateBand template={template} shape={shape} day={day} mealId={meal?.id ?? null} onAddMeal={() => setAddingMeal(true)} />
        <div ref={endRef} aria-hidden />
        {figure.macros ? (
          <div className="pointer-events-none sticky top-14 z-20 h-0 lg:top-0">
            <div className="absolute inset-x-0 top-2">
              <CompactTotalsBar
                visible={passed}
                title={day ? WEEKDAY_LABELS[day].long : showWeek ? "Promedio diario" : "Total del día"}
                totals={figure.macros}
                targetKcal={null}
              />
            </div>
          </div>
        ) : null}

        <div className="mt-6 animate-fade-in lg:mt-8 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-x-20 lg:max-[1240px]:grid-cols-[minmax(0,1fr)_13rem] lg:max-[1240px]:gap-x-8 min-[1600px]:grid-cols-[minmax(0,42rem)_24rem] min-[1600px]:justify-between">
          <div className="min-w-0 max-w-[38rem] space-y-7 min-[1600px]:max-w-none">
            {draft ? (
              <TemplateReview
                templateId={id}
                hints={hints}
                meals={meals.map(({ id: mealId, name, mode }) => ({ id: mealId, name, mode }))}
                sections={sections.map(({ id: sectionId, title }) => ({ id: sectionId, title }))}
              />
            ) : null}

            {!meal ? (
              <section className="py-2">
                <h2 className="text-title-3 font-medium">Armá el día</h2>
                <p className="mt-0.5 text-muted-foreground">Cada comida que agregues levanta una columna.</p>
                <Button onClick={() => setAddingMeal(true)} className="mt-5 h-11 rounded-full px-5">
                  Agregar comida
                </Button>
              </section>
            ) : !weekly.isWeekly ? (
              <Tabs.Content value={meal.id} tabIndex={-1} className="outline-none">
                {reading}
              </Tabs.Content>
            ) : showWeek ? (
              <TemplateWeek
                meals={meals}
                shape={shape}
                ref={weekRef}
                onSelect={(nextDay, mealId) => {
                  moved.current = true;
                  if (mealId) pick(mealId);
                  goToMeal(nextDay, mealId ?? meal.id);
                }}
              />
            ) : (
              <Tabs.Content value={day!} tabIndex={-1} className="outline-none">
                <div className="flex flex-wrap items-center gap-x-1">
                  <p className="mr-auto text-title-3 font-medium">{WEEKDAY_LABELS[day!].long}</p>
                  {dayLoaded ? (
                    <Button variant="ghost" loading={copying} onClick={() => setCopyVariant("to-others")} className={QUIET_BUTTON}>
                      {copying ? null : <Copy aria-hidden />}
                      <span>Copiar <span className="max-sm:hidden">este día </span>a…</span>
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    onClick={() => {
                      moved.current = true;
                      setSelected("WEEK");
                    }}
                    className={cn(QUIET_BUTTON, "-mr-2.5")}
                  >
                    <CalendarRange aria-hidden />
                    Ver la semana
                  </Button>
                </div>
                {!dayLoaded ? (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-muted py-3 pl-4 pr-3 max-lg:bg-background more-contrast:border more-contrast:border-input">
                    <p>El {WEEKDAY_LABELS[day!].lower} todavía no tiene comidas.</p>
                    {weekly.loadedDays.length > 0 ? (
                      <Button variant="secondary" loading={copying} onClick={() => setCopyVariant("into-day")} className="h-11 rounded-full">
                        {copying ? null : <Copy aria-hidden />}
                        Copiar otro día acá
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <MealTabs shapes={shapes} selected={meal.id} onSelect={pick} label={`Comidas del ${WEEKDAY_LABELS[day!].lower}`}>
                  {reading}
                </MealTabs>
              </Tabs.Content>
            )}
          </div>

          <aside className="mt-10 space-y-5 lg:mt-0">
            {notes ? <p className="whitespace-pre-line text-pretty text-muted-foreground-vibrant [overflow-wrap:anywhere]">{notes}</p> : null}
            <PlanSectionsEditor kind="template" ownerId={id} sections={sections} variant="plain" />
            <div className="space-y-1 text-pretty text-subheadline tabular-nums text-muted-foreground">
              {shape.missing === "QUANTITIES" ? <p>{PLAN_IMPORT_TEXT.noQuantities("template")}</p> : null}
              <p>{[fiber, imported, edited].filter(Boolean).join(" · ")}</p>
            </div>
          </aside>
        </div>
      </Tabs.Root>

      <AddMealDialog
        open={addingMeal}
        onClose={() => setAddingMeal(false)}
        onAdded={() => {
          pickNext();
          if (showWeek) setSelected("MON");
        }}
        templateId={id}
      />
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
          onConfirm={(source, to) => run(() => copyDayAction({ kind: "template", ownerId: id, from: source, to }), copiedDayMessage(source, to))}
        />
      ) : null}
    </FoodCatalogProvider>
  );
}

/**
 * La comida elegida. Queda en la dirección (?comida=) sin pedir nada al servidor. `from`: de qué lado llega (-1 izquierda, 1 derecha,
 * 0 ya estaba). `pickNext`: elige la próxima que aparezca, para que la recién agregada quede abierta.
 */
function useMeal(meals: readonly MealView[], initial: string | null) {
  const [picked, setPicked] = useState({ id: initial, from: 0 });
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  const meal = meals.find(({ id }) => id === picked.id) ?? meals[0] ?? null;

  function pick(id: string) {
    const at = (of: string | undefined) => meals.findIndex((other) => other.id === of);
    setPicked({ id, from: Math.sign(at(id) - at(meal?.id)) || 1 });
    const url = new URL(window.location.href);
    url.searchParams.set("comida", id);
    window.history.replaceState(null, "", url.toString());
  }

  useEffect(() => {
    const added = known && meals.find(({ id }) => !known.has(id));
    if (!added) return;
    setKnown(null);
    pick(added.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambian las comidas.
  }, [meals, known]);

  return { meal, from: picked.from, pick, pickNext: () => setKnown(new Set(meals.map(({ id }) => id))) };
}

/** `passed`: la franja ya quedó arriba de lo que se ve. `endRef` va justo debajo de ella. */
function useBandPassed() {
  const endRef = useRef<HTMLDivElement>(null);
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!endRef.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setPassed(!entry.isIntersecting && entry.boundingClientRect.top < window.innerHeight / 2);
    }, { rootMargin: "-56px 0px 0px" }); // lo que tapa la barra del panel
    observer.observe(endRef.current);
    return () => observer.disconnect();
  }, []);
  return { endRef, passed };
}
