"use client";

import { useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import {
  PLAN_IMPORT_TEXT, WEEKDAY_LABELS, computeWeeklyTotals, formatPlanKcal, type TemplateImportHint, type Weekday,
} from "@nutri-bot/core";
import { setMeasureItemQtyAction } from "@/app/(panel)/food-measure-actions";
import { deleteTemplateMealItemAction } from "@/app/(panel)/plantillas/actions";
import { readerHref } from "@/app/(panel)/plantillas/library";
import { MENU_COLUMN, MenuPane } from "@/app/(panel)/plantillas/menu-pane";
import { MenuKcal, WeekDays } from "@/app/(panel)/plantillas/menu-parts";
import { isBlank } from "@/app/(panel)/plantillas/menu-view";
import { useMenus } from "@/app/(panel)/plantillas/menus-context";
import { DaySwap } from "@/app/(panel)/plantillas/swap";
import {
  applyEdit, templateMealShapes, templateShape, type TemplateItem, type TemplateMeal,
} from "@/app/(panel)/plantillas/template-view";
import { menuViewOf } from "@/app/(panel)/plantillas/to-menu-view";
import { setRecipeItemPortionsAction } from "@/app/(panel)/recipe-picker-actions";
import { copyDayAction } from "@/app/(panel)/weekly-menu-actions";
import { FoodCatalogProvider, type FoodOption } from "@/components/food-catalog";
import type { FoodMeasureView } from "@/components/food-measures/types";
import { PlanSectionsEditor } from "@/components/plan-sections/plan-sections-editor";
import type { PlanSectionView } from "@/components/plan-sections/types";
import { TemplateReview } from "@/components/template-import/template-review";
import { Button, ButtonLink, cn } from "@/components/ui";
import { CopyDayDialog } from "@/components/weekly-menu/copy-day-dialog";
import { copiedDayMessage, withArticle } from "@/components/weekly-menu/labels";
import { useMenuUndo } from "@/components/weekly-menu/use-menu-undo";
import { isPlainLeftClick } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { useTrackSave } from "@/lib/track-save";
import { QUIET_BUTTON } from "./add-food";
import { AddMeal } from "./add-meal";
import { EditMeal } from "./edit-meal";
import { InlineText } from "./inline-text";
import { MacrosLine } from "./macros-line";
import { useMenuHeading } from "./menu-heading";
import { SaveNote } from "./save-note";
import { TemplateMenu } from "./template-menu";
import { TemplateWeek } from "./template-week";

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

export interface TemplateEditorProps {
  template: { id: string; title: string; notes: string | null; draft: boolean; imported: string | null; edited: string };
  meals: TemplateMeal[];
  foods: FoodOption[];
  measures: Record<string, FoodMeasureView[]>;
  sections: PlanSectionView[];
  /** Avisos del importador (solo en un borrador). */
  hints: TemplateImportHint[];
}

/**
 * El menú que se estaba leyendo, para cambiarlo en el lugar: la misma columna (plantillas/menu-reader.tsx), con los controles que hacen
 * falta. Todo se guarda solo, con las mismas acciones que el editor de un plan (components/meals-editor.tsx).
 */
export function TemplateEditor({ template, meals: stored, foods, measures, sections, hints }: TemplateEditorProps) {
  const { id, title, notes, draft, imported, edited } = template;
  const { day: chosen, setDay, done, saves } = useMenus();
  const track = useTrackSave();
  // Un cambio de cantidad o un alimento que se quita se ven ya, en todas las cifras; si el servidor no lo acepta, vuelven.
  const [meals, showEdit] = useOptimistic(stored, applyEdit);
  const [, startEdit] = useTransition();
  const { view, shape } = useMemo(() => ({
    view: menuViewOf({ id, title, notes, draft, imported: imported !== null, notices: hints.length, texts: sections }, meals),
    shape: templateShape(draft ? "DRAFT" : "PUBLISHED", meals),
  }), [id, title, notes, draft, imported, hints, sections, meals]);
  const heading = useMenuHeading({ id, title, notes });

  const { isWeekly, loadedDays } = computeWeeklyTotals(meals);
  // Con cuál se abrió: el primero cargado puede cambiar mientras se edita, y la pantalla no se mueve por eso.
  const [opened] = useState(view.firstDay);
  const day = !isWeekly || chosen === "WEEK" ? null : (chosen ?? opened);
  const showWeek = isWeekly && day === null;
  const shapes = useMemo(() => templateMealShapes(meals, day ?? "MON"), [meals, day]);
  const today = day ? shape.days.find(({ weekday }) => weekday === day) : null;
  const dayLoaded = day !== null && loadedDays.includes(day);

  const macros = today ? today.macros : shape.macros;
  const fiber = macros ? `Fibra: ${integer.format(macros.fiber)} g ${day ? `el ${WEEKDAY_LABELS[day].lower}` : "por día"}` : null;

  const { pending: copying, run } = useMenuUndo("template", id);
  const [copyVariant, setCopyVariant] = useState<"to-others" | "into-day" | null>(null);
  const addMealRef = useRef<{ open: () => void }>(null);
  const { goTo, goToNext } = useGoToMeal(meals, day, showWeek ? () => setDay("MON") : null);

  const quantities = useLatest((item, quantity) => {
    const owner = { kind: "template" as const, ownerId: id, itemId: item.id };
    return item.recipe ? setRecipeItemPortionsAction({ ...owner, portions: quantity }) : setMeasureItemQtyAction({ ...owner, qty: quantity });
  });
  function changeQuantity(item: TemplateItem, quantity: number) {
    startEdit(async () => {
      showEdit({ kind: "quantity", itemId: item.id, quantity });
      await quantities.save(item, quantity);
    });
  }

  function removeItem(itemId: string) {
    startEdit(async () => {
      showEdit({ kind: "remove", itemId });
      // Lo que faltaba guardar de su cantidad ya no importa.
      const removal = quantities.drop(itemId);
      const form = new FormData();
      form.set("itemId", itemId);
      form.set("templateId", id);
      const result = await track(deleteTemplateMealItemAction(form).then(() => ({ ok: true as const })));
      if (result.ok) return;
      removal.undo();
      notify.error("No se pudo quitar. Probá de nuevo.");
    });
  }

  const [leaving, setLeaving] = useState(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  /** Vuelve a leer recién cuando no queda nada por guardar; si algo no se guardó, se queda y lo muestra. */
  function finish() {
    if (leaving) return;
    setLeaving(true);
    saves.finish(id, (ok) => {
      if (!here.current) return; // Mientras tanto se eligió otro menú, o se volvió con Atrás.
      if (ok) done(day);
      else setLeaving(false);
    });
  }

  const [firstMeal] = meals;

  return (
    <FoodCatalogProvider foods={foods} measures={measures}>
      <MenuPane
        title={
          <>
            {heading.title.value}
            {view.shape.kcal === null ? null : <span className="font-normal text-muted-foreground">{`  ${formatPlanKcal(view.shape.kcal)} kcal`}</span>}
          </>
        }
        actions={
          <>
            <SaveNote menu={id} />
            <TemplateMenu id={id} onAddMeal={() => addMealRef.current?.open()} />
            <ButtonLink
              href={readerHref(id, day)}
              replace
              prefetch={false}
              data-mode-action
              aria-busy={leaving || undefined}
              onClick={(event) => {
                if (!isPlainLeftClick(event)) return;
                event.preventDefault();
                finish();
              }}
              className="h-11 shrink-0 rounded-full px-4 lg:h-9"
            >
              Listo
            </ButtonLink>
          </>
        }
      >
        <div className={MENU_COLUMN}>
          <h2 id="menu-title" className="sr-only">{title}</h2>
          <div data-part data-flip="title" data-big-title>
            <InlineText
              label="Nombre del menú"
              maxLength={140}
              {...heading.title}
              className="text-title-1 font-semibold md:text-large-title md:font-semibold"
            />
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-6">
            <MenuKcal menu={view} />
            {/* En una semana, los del día elegido van con él. */}
            {day ? null : <MacrosLine of={shape.days[0]} className="mt-1" />}
          </div>
          {shape.missing === "QUANTITIES" && !draft ? <p data-tool className="mt-1 max-w-[34rem] text-pretty text-body text-muted-foreground">{PLAN_IMPORT_TEXT.noQuantities("template")}</p> : null}
          {draft ? (
            <div data-part data-tool>
              <TemplateReview
                templateId={id}
                hints={hints}
                meals={meals.map(({ id: mealId, name, mode }) => ({ id: mealId, name, mode }))}
                sections={sections.map(({ id: sectionId, title: name }) => ({ id: sectionId, title: name }))}
              />
            </div>
          ) : null}
          <div data-part data-flip="notes" className={cn("max-w-[34rem]", draft ? "mt-4" : "mt-2")}>
            <InlineText
              multiline
              label="Notas"
              maxLength={2000}
              placeholder="Agregá una nota: para quién es, qué tener en cuenta."
              {...heading.notes}
              className="text-body text-muted-foreground-vibrant"
            />
          </div>
          {isBlank(view) && firstMeal && !showWeek ? (
            <div data-part data-tool className="mt-5">
              <Button onClick={() => goTo(firstMeal.id, true)} className="h-11 rounded-full px-5">
                Agregar {`a ${withArticle(firstMeal.name)}`.replace(/^a el /, "al ")}{firstMeal.mode === "PER_DAY" && day ? ` del ${WEEKDAY_LABELS[day].lower}` : ""}
              </Button>
            </div>
          ) : null}

          {isWeekly ? (
            <>
              <WeekDays menu={view} day={day} onDay={setDay} />
              <div data-part data-tool className="-ml-2.5 mt-2 flex flex-wrap items-center gap-x-1">
                {dayLoaded ? (
                  <Button variant="ghost" loading={copying} onClick={() => setCopyVariant("to-others")} className={QUIET_BUTTON}>
                    Copiar este día a…
                  </Button>
                ) : null}
                {day && !dayLoaded && loadedDays.length > 0 ? (
                  <Button variant="ghost" loading={copying} onClick={() => setCopyVariant("into-day")} className={QUIET_BUTTON}>
                    Copiar otro día acá
                  </Button>
                ) : null}
                {day ? (
                  <Button variant="ghost" onClick={() => setDay("WEEK")} className={QUIET_BUTTON}>
                    Ver la semana
                  </Button>
                ) : null}
                <MacrosLine of={today} className="ml-auto pl-2.5 max-[1199px]:w-full max-[1199px]:pt-1" />
              </div>
            </>
          ) : null}

          <DaySwap menu={id} day={day} order={meals.map((meal) => meal.id)} className={cn("menu-meals menu-meals-edit relative", isWeekly ? "mt-3" : "mt-8")}>
            {showWeek ? (
              <TemplateWeek
                menu={view}
                onSelect={(next, mealId) => {
                  setDay(next);
                  goTo(mealId);
                }}
              />
            ) : (
              meals.map((meal, i) => (
                <EditMeal
                  key={meal.id}
                  templateId={id}
                  meal={meal}
                  view={view.meals[i]!}
                  shape={shapes[i]!}
                  day={day}
                  isFirst={i === 0}
                  isLast={i === meals.length - 1}
                  onQuantity={changeQuantity}
                  onRemove={removeItem}
                  onModeChanged={(mode) => {
                    // Un menú que se vuelve semanal abre en el lunes, no en la semana entera.
                    if (!isWeekly && mode === "PER_DAY") setDay("MON");
                  }}
                />
              ))
            )}
            <AddMeal ref={addMealRef} templateId={id} names={meals.map(({ name }) => name)} onAdded={goToNext} />
            <div data-part data-flip={sections.length > 0 ? "texts" : undefined} className="border-t border-border pt-5">
              <PlanSectionsEditor kind="template" ownerId={id} sections={sections} variant="plain" />
            </div>
          </DaySwap>
          <p data-tool className="mt-6 text-pretty text-subheadline text-muted-foreground">{[fiber, imported, edited].filter(Boolean).join(" · ")}</p>
        </div>
      </MenuPane>

      {day ? (
        <CopyDayDialog
          open={copyVariant !== null}
          onOpenChange={(open) => {
            if (!open) setCopyVariant(null);
          }}
          variant={copyVariant ?? "to-others"}
          day={day}
          loadedDays={loadedDays}
          onConfirm={(source, to) => run(() => copyDayAction({ kind: "template", ownerId: id, from: source, to }), copiedDayMessage(source, to))}
        />
      ) : null}
    </FoodCatalogProvider>
  );
}

/**
 * Tocando «+» varias veces seguidas se guarda de a una: mientras una está en camino solo cuenta la última. Todas esperan a que quede
 * guardada, y si no se puede se avisa una vez.
 */
function useLatest(send: (item: TemplateItem, quantity: number) => Promise<{ ok: true } | { ok: false; error: string }>) {
  const track = useTrackSave();
  const going = useRef(new Map<string, { latest: number; saved: Promise<void> }>());
  const dropped = useRef(new Map<string, (() => void) | null>());
  const save = (item: TemplateItem, quantity: number): Promise<void> => {
    const now = going.current.get(item.id);
    if (now) {
      now.latest = quantity;
      return now.saved;
    }
    const next = { latest: quantity, saved: Promise.resolve() };
    const untilLatest = async () => {
      for (;;) {
        const sent = next.latest;
        const result = await send(item, sent);
        if (dropped.current.has(item.id)) {
          if (!result.ok || next.latest !== sent) dropped.current.set(item.id, () => void save(item, next.latest));
          return { ok: true as const };
        }
        if (!result.ok || next.latest === sent) return result;
      }
    };
    going.current.set(item.id, next);
    next.saved = track(untilLatest()).then((result) => {
      going.current.delete(item.id);
      if (!result.ok) notify.error(result.error);
    });
    return next.saved;
  };
  return {
    save,
    /** Se quita el alimento; `undo` si al final no se pudo, y guarda la cantidad que había quedado. */
    drop(itemId: string) {
      dropped.current.set(itemId, null);
      return {
        undo() {
          const resume = dropped.current.get(itemId);
          dropped.current.delete(itemId);
          resume?.();
        },
      };
    },
  };
}

/** Lleva a una comida: la trae a la vista y deja el foco en su «Agregar», o lo abre. `goToNext`: a la próxima que aparezca. */
function useGoToMeal(meals: readonly TemplateMeal[], day: Weekday | null, leaveWeek: (() => void) | null) {
  const [target, setTarget] = useState<{ id: string; open: boolean } | null>(null);
  const known = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    const added = known.current && meals.find(({ id }) => !known.current!.has(id));
    if (!added) return;
    known.current = null;
    setTarget({ id: added.id, open: false });
    leaveWeek?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando aparece una comida.
  }, [meals]);
  useEffect(() => {
    if (!target) return;
    const meal = document.getElementById(`meal-${target.id}`);
    const add = meal?.querySelector<HTMLButtonElement>("[data-add-to-meal]");
    if (!meal || !add) return;
    setTarget(null);
    if (target.open) return add.click();
    meal.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    add.focus({ preventScroll: true });
  }, [target, day, meals]);
  return {
    goTo: (id: string | null, open = false) => setTarget(id === null ? null : { id, open }),
    goToNext: () => {
      known.current = new Set(meals.map(({ id }) => id));
    },
  };
}
