"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { CalendarRange, Copy } from "lucide-react";
import {
  PLAN_IMPORT_TEXT, WEEKDAY_LABELS, WEEKDAYS, computeWeeklyTotals, planFigure, type TemplateImportHint, type Weekday,
} from "@nutri-bot/core";
import { deleteTemplateMealItemAction } from "@/app/(panel)/plantillas/actions";
import {
  applyEdit, templateMealShapes, templateShape, type TemplateItem, type TemplateMeal as TemplateMealView,
} from "@/app/(panel)/plantillas/template-view";
import { TEMPLATE_BODY } from "@/app/(panel)/plantillas/templates-frame";
import { setMeasureItemQtyAction } from "@/app/(panel)/food-measure-actions";
import { setRecipeItemPortionsAction } from "@/app/(panel)/recipe-picker-actions";
import { copyDayAction } from "@/app/(panel)/weekly-menu-actions";
import { FoodCatalogProvider, type FoodOption } from "@/components/food-catalog";
import type { FoodMeasureView } from "@/components/food-measures/types";
import { useMenuDay } from "@/components/meals-editor";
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
import { notify } from "@/lib/notify";
import { toDayParam } from "@/components/weekly-menu/day-param";
import { AddMealDialog } from "./add-meal-dialog";
import { addressWriter } from "./address";
import { QUIET_BUTTON } from "./add-to-meal";
import type { Side } from "./energy-motion";
import { MealTabs } from "./meal-tabs";
import { TemplateBand } from "./template-band";
import { TemplateMeal } from "./template-meal";
import { TemplateWeek } from "./template-week";

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

export interface TemplateEditorProps {
  template: { id: string; title: string; notes: string | null; draft: boolean; imported: string | null; edited: string };
  meals: TemplateMealView[];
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
 * La plantilla abierta: arriba la franja con sus columnas y, debajo de ellas, una sola comida, la elegida; debajo del título, sus notas y
 * sus textos. Usa las mismas acciones que el editor de un plan (components/meals-editor.tsx).
 */
export function TemplateEditor({ template, meals: saved, foods, measures, sections, hints, initialDay, initialMeal }: TemplateEditorProps) {
  const { id, notes, draft, imported, edited } = template;
  // Un cambio de cantidad o un alimento que se quita se ven ya, en todas las cifras; si el servidor no lo acepta, vuelven.
  const [meals, showEdit] = useOptimistic(saved, applyEdit);
  const [, startEdit] = useTransition();
  const shape = useMemo(() => templateShape(draft ? "DRAFT" : "PUBLISHED", meals), [draft, meals]);
  const weekly = computeWeeklyTotals(meals);
  const { selected, setSelected, goToMeal } = useMenuDay(initialDay, weekly.isWeekly, false);
  const day = weekly.isWeekly && selected !== "WEEK" ? selected : null;
  const showWeek = weekly.isWeekly && day === null;
  const [from, setFrom] = useState<Side>(0);
  const [live, setLive] = useState(false);
  const { meal, picked, pick, pickNext } = useMeal(meals, initialMeal, setFrom);
  useAddress(picked, weekly.isWeekly ? toDayParam(selected) : null, live);
  const pickDay = (next: Weekday) => {
    setFrom(day ? sideOf(WEEKDAYS.indexOf(day), WEEKDAYS.indexOf(next)) : 0);
    setSelected(next);
  };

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

  function changeQuantity(item: TemplateItem, quantity: number) {
    startEdit(async () => {
      showEdit({ kind: "quantity", itemId: item.id, quantity });
      const owner = { kind: "template" as const, ownerId: id, itemId: item.id };
      const result = item.recipe
        ? await setRecipeItemPortionsAction({ ...owner, portions: quantity })
        : await setMeasureItemQtyAction({ ...owner, qty: quantity });
      if (!result.ok) notify.error(result.error);
    });
  }

  async function removeItem(formData: FormData) {
    showEdit({ kind: "remove", itemId: String(formData.get("itemId")) });
    await deleteTemplateMealItemAction(formData);
  }

  const reading = meal ? (
    <TemplateMeal
      templateId={id}
      meal={meal}
      shape={shapes.find((s) => s.id === meal.id)!}
      day={day}
      weekly={weekly.isWeekly}
      from={from}
      live={live}
      rangeAbove={!weekly.isWeekly && meals.length <= 3}
      isFirst={meal === meals[0]}
      isLast={meal === meals.at(-1)}
      onQuantity={changeQuantity}
      onRemove={removeItem}
      onAddRecipe={() => {
        setPicker({ mealId: meal.id, day });
        setPickerOpen(true);
      }}
      onModeChanged={(mode) => {
        // Una plantilla que se vuelve semanal abre en el lunes, no en la semana entera.
        if (!weekly.isWeekly && mode === "PER_DAY") setSelected("MON");
      }}
    />
  ) : null;
  function choose(value: string, dragging = false) {
    setLive(dragging);
    if (weekly.isWeekly) pickDay(value as Weekday);
    else pick(value);
  }

  return (
    <FoodCatalogProvider foods={foods} measures={measures}>
      <Tabs.Root
        value={(weekly.isWeekly ? day : meal?.id) ?? ""}
        onValueChange={(value) => choose(value)}
        // En la semana entera no hay ninguna elegida: pasar con el teclado por las columnas no la cambia.
        activationMode={showWeek ? "manual" : "automatic"}
      >
        <TemplateBand template={template} shape={shape} day={day} mealId={meal?.id ?? null} onSelect={choose} onAddMeal={() => setAddingMeal(true)} />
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

        <div className={cn(TEMPLATE_BODY, "animate-fade-in")}>
          {/* Debajo del título: lo que es de la plantilla o del día. */}
          <div className="empty:hidden max-lg:px-2 max-lg:pt-5 lg:pt-6">
            {draft ? (
              <div className="pb-5">
                <TemplateReview
                  templateId={id}
                  hints={hints}
                  meals={meals.map(({ id: mealId, name, mode }) => ({ id: mealId, name, mode }))}
                  sections={sections.map(({ id: sectionId, title }) => ({ id: sectionId, title }))}
                />
              </div>
            ) : null}
            {day && meal ? (
              <div className="-ml-2.5 flex flex-wrap items-center gap-x-1 lg:mb-4 lg:flex-col lg:items-start">
                <Button
                  variant="ghost"
                  onClick={() => {
                    moved.current = true;
                    setSelected("WEEK");
                  }}
                  className={QUIET_BUTTON}
                >
                  <CalendarRange aria-hidden />
                  Ver la semana
                </Button>
                {dayLoaded ? (
                  <Button variant="ghost" loading={copying} onClick={() => setCopyVariant("to-others")} className={QUIET_BUTTON}>
                    {copying ? null : <Copy aria-hidden />}
                    <span>Copiar <span className="max-sm:hidden">este día </span>a…</span>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Debajo de las columnas, de borde a borde: sale del piso de la elegida. */}
          <div className="min-w-0 max-lg:px-2 max-lg:pt-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:pb-4 lg:pt-4">
            {!meal ? (
              <section className="py-2">
                <h2 className="text-title-3 font-medium">Armá el día</h2>
                <p className="mt-0.5 text-muted-foreground">Cada comida que agregues levanta una columna.</p>
                <Button onClick={() => setAddingMeal(true)} className="mt-5 h-11 rounded-full px-5">
                  Agregar comida
                </Button>
              </section>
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
              <Tabs.Content value={day ?? meal.id} tabIndex={-1} className="outline-none">
                {day ? (
                  <>
                    {!dayLoaded ? (
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-body-lg">El {WEEKDAY_LABELS[day].lower} todavía no tiene comidas.</p>
                        {weekly.loadedDays.length > 0 ? (
                          <Button variant="secondary" loading={copying} onClick={() => setCopyVariant("into-day")} className="h-11 rounded-full">
                            {copying ? null : <Copy aria-hidden />}
                            Copiar otro día acá
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    <MealTabs shapes={shapes} selected={meal.id} onSelect={(value) => { setLive(false); pick(value); }} label={`Comidas del ${WEEKDAY_LABELS[day].lower}`}>
                      {reading}
                    </MealTabs>
                  </>
                ) : (
                  reading
                )}
              </Tabs.Content>
            )}
          </div>

          <aside className="space-y-4 max-lg:mt-8 max-lg:px-2 lg:pb-8 lg:[div:empty+div+&]:pt-6">
            {notes ? <p className="whitespace-pre-line text-pretty text-body text-muted-foreground-vibrant [overflow-wrap:anywhere]">{notes}</p> : null}
            <PlanSectionsEditor kind="template" ownerId={id} sections={sections} variant="plain" />
            <div className="space-y-1 text-pretty text-callout tabular-nums text-muted-foreground">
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

const sideOf = (from: number, to: number) => Math.sign(to - from) as Side;

/**
 * La comida elegida. `onSide`: de qué lado llega. `pickNext`: elige la
 * próxima que aparezca, para que la recién agregada quede abierta.
 */
function useMeal(meals: readonly TemplateMealView[], initial: string | null, onSide: (side: Side) => void) {
  const [picked, setPicked] = useState(initial);
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  const meal = meals.find(({ id }) => id === picked) ?? meals[0] ?? null;

  function pick(id: string) {
    const at = (of: string | undefined) => meals.findIndex((other) => other.id === of);
    onSide(sideOf(at(meal?.id), at(id)));
    setPicked(id);
  }

  useEffect(() => {
    const added = known && meals.find(({ id }) => !known.has(id));
    if (!added) return;
    setKnown(null);
    pick(added.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando cambian las comidas.
  }, [meals, known]);

  return { meal, picked, pick, pickNext: () => setKnown(new Set(meals.map(({ id }) => id))) };
}

/** ?comida= y ?dia=, sin pedir nada al servidor. `live`: se está arrastrando. */
function useAddress(comida: string | null, dia: string | null, live: boolean) {
  const [writer] = useState(() => addressWriter(() => window.location.href, (href) => window.history.replaceState(null, "", href)));
  useEffect(() => writer.update({ comida, dia }, live), [writer, comida, dia, live]);
  useEffect(() => writer.cancel, [writer]);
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
