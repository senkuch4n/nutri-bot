"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { unstable_rethrow, useRouter } from "next/navigation";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import {
  PLAN_IMPORT_TEXT, WEEKDAY_LABELS, computeWeeklyTotals, formatMacrosLine, summarizeDayStatus, type PlanMeasure, type Weekday,
} from "@nutri-bot/core";
import { WeekDays } from "@/app/(panel)/plantillas/menu-parts";
import { PARTIAL } from "@/app/(panel)/plantillas/menu-view";
import { saves } from "@/app/(panel)/plantillas/saves";
import { DaySwap } from "@/app/(panel)/plantillas/swap";
import { templateMealShapes, templateShape, type TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { menuViewOf } from "@/app/(panel)/plantillas/to-menu-view";
import { copyDayAction } from "@/app/(panel)/weekly-menu-actions";
import { useConfirm } from "@/components/confirm";
import { FoodCatalogProvider, type FoodOption } from "@/components/food-catalog";
import type { FoodMeasureView } from "@/components/food-measures/types";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { PlanSectionsEditor } from "@/components/plan-sections/plan-sections-editor";
import type { PlanSectionView } from "@/components/plan-sections/types";
import { RecipePickerSheet } from "@/components/recipe-picker/recipe-picker-sheet";
import { useScrollEdge } from "@/components/shell/use-scroll-edge";
import { QUIET_BUTTON } from "@/components/template-editor/add-food";
import { AddMeal } from "@/components/template-editor/add-meal";
import { EditMeal } from "@/components/template-editor/edit-meal";
import { MenuOwnerContext, type MenuOwner } from "@/components/template-editor/menu-owner";
import { SaveNote } from "@/components/template-editor/save-note";
import { TemplateWeek } from "@/components/template-editor/template-week";
import { useGoToMeal, useMealEdits } from "@/components/template-editor/use-meal-edits";
import { Button, cn } from "@/components/ui";
import { CopyDayDialog } from "@/components/weekly-menu/copy-day-dialog";
import { toDayParam } from "@/components/weekly-menu/day-param";
import type { DaySelection } from "@/components/weekly-menu/day-selector";
import type { PlanTargetView } from "@/components/weekly-menu/day-target-strip";
import { copiedDayMessage } from "@/components/weekly-menu/labels";
import { useMenuUndo } from "@/components/weekly-menu/use-menu-undo";
import { notify } from "@/lib/notify";
import { SaveScopeContext } from "@/lib/track-save";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  addPlanMealAction, addPlanMealItemAction, deletePlanAction, deletePlanMealAction, deletePlanMealItemAction,
} from "./actions";
import { AiPlanForm } from "./ai-plan-form";
import { Disclosure } from "./disclosure";
import { PlanCloud, usePlanHeading, type PlanAbout } from "./plan-cloud";
import { PlanPdfAbout, PlanPdfButtons, PlanPdfNotices, usePlanPdf, type PlanPdfView } from "./plan-pdf-actions";
import { PlanTarget } from "./plan-target";
import "@/app/(panel)/plantillas/templates.css";
import "./plan.css";

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

export interface PlanEditorProps {
  plan: PlanAbout & { updated: string };
  /** `about`: "33 años, 78,2 kg". */
  patient: { id: string; name: string; about: string | null };
  meals: TemplateMeal[];
  foods: FoodOption[];
  measures: Record<string, FoodMeasureView[]>;
  sections: PlanSectionView[];
  /** Lo que se prescribió en la consulta; null si todavía no se calculó. */
  target: PlanTargetView | null;
  /** Sin objetivo, dónde se calcula. */
  targetMissingHref: string | null;
  /** El de la dirección (?dia=), o con cuál abre. */
  initialDay: DaySelection;
  pdf: PlanPdfView;
  micronutrients: ReactNode;
  variant: "page" | "modal";
}

/**
 * El plan de un paciente: se lee entero y se cambia en el lugar, con las mismas piezas que un menú de Plantillas
 * (components/template-editor). Todo se guarda solo.
 */
export function PlanEditor(props: PlanEditorProps) {
  const { id } = props.plan;
  const owner = useMemo((): MenuOwner => ({
    kind: "plan", id, field: "planId", saves,
    addMeal: addPlanMealAction, deleteMeal: deletePlanMealAction, addItem: addPlanMealItemAction, deleteItem: deletePlanMealItemAction,
  }), [id]);
  const scope = useMemo(() => saves.scope(id), [id]);
  return (
    <SaveScopeContext.Provider value={scope}>
      <MenuOwnerContext.Provider value={owner}>
        <Editor {...props} />
      </MenuOwnerContext.Provider>
    </SaveScopeContext.Provider>
  );
}

function Editor({ plan, patient, meals: stored, foods, measures, sections, target, targetMissingHref, initialDay, pdf: pdfView, micronutrients, variant }: PlanEditorProps) {
  const { id, title, notes } = plan;
  const router = useRouter();
  const heading = usePlanHeading(plan, () => router.push(`/pacientes/${patient.id}/planes/${id}`));
  const { meals, changeQuantity, removeItem } = useMealEdits(stored);
  const usedIds = useMemo(() => meals.flatMap(({ items }) => items.flatMap(({ foodId }) => foodId ?? [])), [meals]);
  const { view, shape } = useMemo(() => ({
    view: menuViewOf({ id, title, notes, draft: false, imported: false, notices: 0, texts: sections }, meals),
    shape: templateShape("PUBLISHED", meals),
  }), [id, title, notes, sections, meals]);

  const { isWeekly, loadedDays } = computeWeeklyTotals(meals);
  const [chosen, setDay] = useDayInAddress(initialDay, isWeekly);
  const day: Weekday | null = isWeekly && chosen !== "WEEK" ? chosen : null;
  const showWeek = isWeekly && day === null;
  const shapes = useMemo(() => templateMealShapes(meals, day ?? "MON"), [meals, day]);
  const dayLoaded = day !== null && loadedDays.includes(day);

  // Lo que dice la nube: el día elegido o, viendo la semana, su promedio.
  const measure: PlanMeasure = (day ? shape.days.find(({ weekday }) => weekday === day) : isWeekly ? null : shape.days[0])
    ?? { kcal: shape.kcal, macros: shape.macros, alcohol: 0, shares: null, partial: shape.partial };
  const said = [
    day ? `el ${WEEKDAY_LABELS[day].lower}` : isWeekly ? "por día, en promedio" : shape.optionsOnly ? "en promedio" : "por día",
    measure.partial ? PARTIAL : null,
    day && shape.kcal !== null ? `${integer.format(shape.kcal)} en promedio en la semana` : null,
  ].filter(Boolean).join(", ");
  const empty = !meals.some((meal) => meal.items.length > 0);

  const { pending: copying, run } = useMenuUndo("plan", id);
  const [copyVariant, setCopyVariant] = useState<"to-others" | "into-day" | null>(null);
  const addMealRef = useRef<{ open: () => void }>(null);
  const { goTo, goToNext } = useGoToMeal(meals, day, showWeek ? () => setDay("MON") : null);
  // Un solo buscador de recetas para todas las comidas. `picker` se conserva al cerrar: el panel sale con su contenido.
  const [picker, setPicker] = useState<{ mealId: string; day: Weekday | null } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const pdf = usePlanPdf(id, pdfView, () => new Promise((resolve) => saves.finish(id, resolve)));
  const { deleting, remove } = useDeletePlan(id, patient.id);

  const cloud = useRef<HTMLDivElement>(null);
  const passed = usePassed(cloud);
  useRefreshAfterLeaving();

  return (
    <FoodCatalogProvider foods={foods} measures={measures} usedIds={usedIds}>
      <div className="plan-enter">
        <h1 className="sr-only">{`Plan de ${patient.name}: ${title}`}</h1>
        <PlanBar
          variant={variant}
          back={{ href: `/pacientes/${patient.id}?tab=planes`, name: patient.name }}
          passed={passed}
          summary={measure.macros ? `${formatMacrosLine(measure.macros)}${target ? `, de ${integer.format(target.kcal)} kcal` : ""}` : title}
        >
          <span className="max-sm:hidden"><SaveNote /></span>
          <PlanPdfButtons pdf={pdf} />
          <MoreActionsMenu
            label="Más opciones del plan"
            className="shrink-0 rounded-full"
            actions={[
              ...(showWeek ? [] : [{ key: "meal", label: "Agregar comida", icon: <Plus />, onSelect: () => addMealRef.current?.open() }]),
              { key: "delete", label: deleting ? "Borrando…" : "Borrar plan", icon: <Trash2 />, destructive: true, onSelect: remove },
            ]}
          />
        </PlanBar>

        <PlanPdfNotices pdf={pdf} design={pdfView.design} />
        <PlanCloud
          ref={cloud}
          heading={heading}
          patient={[patient.name, patient.about].filter(Boolean).join(", ")}
          updated={plan.updated}
          measure={measure}
          missing={shape.missing}
          about={said.charAt(0).toUpperCase() + said.slice(1)}
          fiber={measure.macros ? `Fibra ${integer.format(measure.macros.fiber)} g` : null}
          meals={showWeek ? [] : shapes}
          onMeal={(mealId) => scrollToMeal(mealId)}
          saveNote={<SaveNote />}
        />

        {target && measure.macros ? <PlanTarget totals={measure.macros} target={target} /> : null}
        <div className="mt-3 flex flex-wrap justify-between gap-x-8 gap-y-1 px-1">
          <p className="text-callout text-muted-foreground">
            {target ? target.sourceLabel : targetMissingHref ? (
              <>
                Calculá el requerimiento para ver cuánto falta.{" "}
                <Link href={targetMissingHref} className="touch-target relative rounded-sm text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">
                  Ir a la consulta
                </Link>
              </>
            ) : null}
          </p>
          <PlanPdfAbout {...pdfView} />
        </div>
        {shape.missing === "QUANTITIES" ? <p className="mt-3 max-w-[38rem] text-pretty px-1 text-body text-muted-foreground">{PLAN_IMPORT_TEXT.noQuantities("plan")}</p> : null}

        {/* HU-018b: la IA corre si el plan no tiene ítems (las comidas por defecto están vacías). */}
        {empty ? (
          <section aria-labelledby="plan-ia" className="mt-8 px-1">
            <h2 id="plan-ia" className="text-title-3">Armar con IA</h2>
            <AiPlanForm planId={id} patientId={patient.id} />
          </section>
        ) : null}

        {isWeekly ? (
          <div className="px-1">
            <WeekDays menu={view} day={day} onDay={setDay} />
            <div className="-ml-2.5 mt-2 flex flex-wrap items-center gap-x-1">
              {dayLoaded ? (
                <Button variant="ghost" loading={copying} onClick={() => setCopyVariant("to-others")} className={QUIET_BUTTON}>Copiar este día a…</Button>
              ) : null}
              {day && !dayLoaded && loadedDays.length > 0 ? (
                <Button variant="ghost" loading={copying} onClick={() => setCopyVariant("into-day")} className={QUIET_BUTTON}>Copiar otro día acá</Button>
              ) : null}
              {day ? <Button variant="ghost" onClick={() => setDay("WEEK")} className={QUIET_BUTTON}>Ver la semana</Button> : null}
            </div>
          </div>
        ) : null}

        <DaySwap menu={id} day={day} order={meals.map((meal) => meal.id)} className="menu-meals menu-meals-edit plan-meals relative mt-4 pl-1">
          {showWeek ? (
            <TemplateWeek
              menu={view}
              dayNote={(weekday) => {
                const macros = shape.days.find((one) => one.weekday === weekday)?.macros;
                return target && macros ? summarizeDayStatus(macros, target) : null;
              }}
              onSelect={(next, mealId) => {
                setDay(next);
                goTo(mealId);
              }}
            />
          ) : (
            <>
              {meals.map((meal, i) => (
                <EditMeal
                  key={meal.id}
                  meal={meal}
                  view={view.meals[i]!}
                  shape={shapes[i]!}
                  day={day}
                  isFirst={i === 0}
                  isLast={i === meals.length - 1}
                  onQuantity={changeQuantity}
                  onRemove={removeItem}
                  onModeChanged={(mode) => {
                    // Un plan que se vuelve semanal abre en el lunes, no en la semana entera.
                    if (!isWeekly && mode === "PER_DAY") setDay("MON");
                  }}
                  onAddRecipe={() => {
                    setPicker({ mealId: meal.id, day });
                    setPickerOpen(true);
                  }}
                />
              ))}
              <AddMeal ref={addMealRef} names={meals.map(({ name }) => name)} onAdded={goToNext} />
            </>
          )}
        </DaySwap>

        <section aria-labelledby="plan-textos" className="plan-texts mt-6 px-1">
          <h2 id="plan-textos" className="mb-3 text-title-3">Textos del plan</h2>
          <PlanSectionsEditor kind="plan" ownerId={id} sections={sections} variant="plain" />
        </section>
        <Disclosure title="Micronutrientes" description="Aporte del plan frente a lo recomendado por día para adultos sanos">
          {micronutrients}
        </Disclosure>
      </div>

      <RecipePickerSheet
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        kind="plan"
        ownerId={id}
        meals={meals}
        mealId={picker?.mealId ?? null}
        focusDay={picker?.day ?? null}
        target={target}
      />
      {day ? (
        <CopyDayDialog
          open={copyVariant !== null}
          onOpenChange={(open) => {
            if (!open) setCopyVariant(null);
          }}
          variant={copyVariant ?? "to-others"}
          day={day}
          loadedDays={loadedDays}
          onConfirm={(source, to) => run(() => copyDayAction({ kind: "plan", ownerId: id, from: source, to }), copiedDayMessage(source, to))}
        />
      ) : null}
    </FoodCatalogProvider>
  );
}

/** Volver, los totales cuando la nube ya pasó, y lo que se hace con el plan entero. Queda siempre a mano. */
function PlanBar({ variant, back, passed, summary, children }: {
  variant: PlanEditorProps["variant"];
  back: { href: string; name: string };
  passed: boolean;
  summary: string;
  children: ReactNode;
}) {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const { sentinelRef, scrolled } = useScrollEdge(desktop ? 0 : 56);
  return (
    <>
      <div ref={sentinelRef} aria-hidden className={cn("pointer-events-none h-px", variant === "modal" && "-mt-6")} />
      <div
        data-scrolled={scrolled}
        data-titled={passed ? "" : undefined}
        className={cn(
          "material-chrome sticky z-20 mb-2 flex items-center gap-1 py-2",
          // En el modal se pega al borde del diálogo (su cuerpo tiene 24 px de aire) y, sin scroll, deja ver y tocar la ✕.
          variant === "modal"
            ? "pointer-events-none -top-6 -mx-6 py-3 pl-6 pr-16 *:pointer-events-auto data-[scrolled=false]:bg-transparent data-[scrolled=false]:[-webkit-backdrop-filter:none] data-[scrolled=false]:[backdrop-filter:none]"
            : "top-14 -mx-6 px-6 lg:top-0 lg:-mx-10 lg:px-10",
        )}
      >
        <Link
          href={back.href}
          aria-label={`Volver a ${back.name}`}
          className="press-none -ml-2 flex h-11 min-w-0 shrink items-center gap-0.5 rounded-full pl-1 pr-3 text-callout transition-colors duration-hover hover:bg-black/[0.05] pressed:opacity-60 md:h-10"
        >
          <ChevronLeft className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
          <span className="truncate max-sm:hidden">{back.name}</span>
        </Link>
        <p aria-hidden className="menu-bar-title mr-auto min-w-0 flex-1 truncate px-2 text-callout tabular-nums text-muted-foreground max-md:invisible">{summary}</p>
        {children}
      </div>
    </>
  );
}

/** Si ya se scrolleó más allá de `ref`. Sin root: vale para la página y para el modal de la ficha. */
function usePassed(ref: React.RefObject<HTMLElement | null>) {
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry) setPassed(!entry.isIntersecting && entry.boundingClientRect.bottom < window.innerHeight / 2);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return passed;
}

function scrollToMeal(id: string) {
  document.getElementById(`meal-${id}`)?.scrollIntoView({
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    block: "start",
  });
}

/** El día elegido vive en la dirección (?dia=): una recarga lo conserva. */
function useDayInAddress(initial: DaySelection, isWeekly: boolean) {
  const [day, setDay] = useState<DaySelection>(initial);
  useEffect(() => {
    if (!isWeekly) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("dia") === toDayParam(day)) return;
    url.searchParams.set("dia", toDayParam(day));
    window.history.replaceState(null, "", url.toString());
  }, [day, isWeekly]);
  return [day, setDay] as const;
}

/** Al volver a la ficha puede quedar algo guardándose: cuando termina, la ficha se actualiza. */
function useRefreshAfterLeaving() {
  const router = useRouter();
  useEffect(
    () => () => {
      // Después de que cada texto a medio escribir se mandó a guardar (use-draft.ts).
      setTimeout(() => {
        if (saves.saving()) saves.whenSaved(() => router.refresh());
      });
    },
    [router],
  );
}

function useDeletePlan(id: string, patientId: string) {
  const confirm = useConfirm();
  const [deleting, startDelete] = useTransition();
  // La confirmación se pide fuera de la transición: ver el aviso de useConfirm.
  async function remove() {
    const ok = await confirm({
      title: "¿Borrar este plan?",
      description: "Se borran el plan y todas sus comidas. Esta acción no se puede deshacer.",
      confirmLabel: "Borrar plan",
    });
    if (!ok) return;
    const forgotten = saves.forget(id);
    startDelete(async () => {
      try {
        await deletePlanAction(id, patientId);
      } catch (error) {
        unstable_rethrow(error); // Borrado: vuelve a la ficha.
        forgotten.undo();
        notify.error("No se pudo borrar. Probá de nuevo.");
      }
    });
  }
  return { deleting, remove };
}
