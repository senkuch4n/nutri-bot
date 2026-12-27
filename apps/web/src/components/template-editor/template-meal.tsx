"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import {
  MEASURE_QTY_MAX, MEASURE_QTY_MIN, MEASURE_TEXT, RECIPE_PICKER_TEXT, WEEKDAY_LABELS, formatGrams, formatPlanKcal, formatPortions, hasAlcohol,
  itemsForDay, measureAmountText, measureItemGrams, measureStepperAriaLabel, scaleMacros, stepMeasureQty,
  type AtwaterBreakdown, type Macros, type MealMode, type PlanMealShape, type Weekday,
} from "@nutri-bot/core";
import { deleteTemplateMealAction, deleteTemplateMealItemAction } from "@/app/(panel)/plantillas/actions";
import type { MeasureItemView } from "@/components/food-measures/types";
import { useMeasureItemQty } from "@/components/food-measures/use-measure-item-qty";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { PortionStepper } from "@/components/recipe-picker/portion-stepper";
import type { RecipeItemView } from "@/components/recipe-picker/types";
import { useRecipePortions } from "@/components/recipe-picker/use-recipe-item-actions";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { StepperControl } from "@/components/stepper-control";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/components/ui";
import { itemLabel } from "@/components/weekly-menu/labels";
import { MealCardMenu } from "@/components/weekly-menu/meal-card-menu";
import { recipePhotoUrl } from "@/lib/recipe-view";
import { AddToMeal, QUIET_BUTTON } from "./add-to-meal";
import { ItemMacros } from "./item-macros";

/** La comida elegida, para leerla: cada alimento es un renglón, y tocarlo abre lo que se puede hacer con él. */
export function TemplateMeal({
  templateId,
  meal,
  shape,
  day,
  weekly,
  isFirst,
  isLast,
  onAddRecipe,
  onModeChanged,
}: {
  templateId: string;
  meal: MealView;
  shape: PlanMealShape;
  /** Día elegido de una semana; null si la plantilla es un solo día. */
  day: Weekday | null;
  weekly: boolean;
  isFirst: boolean;
  isLast: boolean;
  onAddRecipe: () => void;
  onModeChanged: (mode: MealMode) => void;
}) {
  const [openItem, setOpenItem] = useState<string | null>(null);
  const perDay = meal.mode === "PER_DAY" && day !== null;
  const items = day ? itemsForDay(meal, day) : meal.items;
  const where = perDay ? `${meal.name} del ${WEEKDAY_LABELS[day].lower}` : meal.name;
  const aside = [
    meal.isOptions
      ? `elegí una${shape.range ? `, de ${formatPlanKcal(shape.range.min)} a ${formatPlanKcal(shape.range.max)} kcal` : ""}`
      : null,
    weekly && meal.mode === "EVERY_DAY" ? "todos los días" : null,
    shape.partial ? "suma parcial" : null,
    hasAlcohol(shape) ? `con ${Math.round(shape.alcohol)} g de alcohol` : null,
  ].filter(Boolean).join(", ");
  const quiet = "text-callout text-muted-foreground";
  const { sectionRef, onRemove } = useFocusAfterRemove(items);

  return (
    <section ref={sectionRef} id={`meal-${meal.id}`} tabIndex={-1} aria-label={where} className="scroll-mt-20 outline-none [--edge:2.25rem] lg:scroll-mt-6 lg:[--edge:2.75rem]">
      <header className="grid grid-cols-[minmax(0,1fr)_auto_var(--edge)] items-baseline gap-x-2">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <h2 className="text-title-1 font-medium [overflow-wrap:anywhere]">{meal.name}</h2>
          {aside ? <p className={cn(quiet, "max-sm:order-last max-sm:w-full")}>{aside}</p> : null}
          <div className="self-center lg:ml-1 [&>button]:h-7 [&>button]:w-9 [&>button]:rounded-full [&>button]:text-muted-foreground [&_svg]:!size-[1.125rem]">
            <MealCardMenu
              kind="template"
              ownerId={templateId}
              ownerField="templateId"
              meal={meal}
              day={day}
              isFirst={isFirst}
              isLast={isLast}
              deleteMealAction={deleteTemplateMealAction}
              onModeChanged={onModeChanged}
            />
          </div>
        </div>
        {shape.kcal === null ? null : (
          <>
            <p className="whitespace-nowrap text-title-1 font-medium tracking-[-0.03em] tabular-nums">
              {shape.choices ? <span className={cn(quiet, "font-normal")}>promedio </span> : null}
              {formatPlanKcal(shape.kcal)}
            </p>
            <p className={cn(quiet, "-ml-1")}>kcal</p>
          </>
        )}
      </header>

      {items.length > 0 ? (
        <ul className="-mx-3 mt-2">
          {items.map((item) => {
            const props = { templateId, item, where, onRemove, open: openItem === item.id, onToggle: () => setOpenItem((id) => (id === item.id ? null : item.id)) };
            if (item.recipe) return <RecipeRow key={item.id} {...props} recipe={item.recipe} />;
            if (item.measure) return <MeasureRow key={item.id} {...props} measure={item.measure} />;
            return (
              <ItemRow
                key={item.id}
                {...props}
                detail={[item.notes]}
                amount={item.quantityGrams ? formatGrams(Number(item.quantityGrams)) : null}
                macros={item.macros}
                breakdown={item.kcalBreakdown}
              />
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 py-2 text-muted-foreground">Sin alimentos todavía</p>
      )}

      <AddToMeal
        mealId={meal.id}
        templateId={templateId}
        weekday={perDay ? day : ""}
        where={where}
        submitLabel={perDay ? `Agregar al ${WEEKDAY_LABELS[day].lower}` : "Agregar"}
        onAddRecipe={onAddRecipe}
      />
    </section>
  );
}

/** Al quitar un alimento el foco se iría con su renglón: pasa al que ocupa su lugar, al anterior o a «Agregar». */
function useFocusAfterRemove(items: readonly MealItemView[]) {
  const sectionRef = useRef<HTMLElement>(null);
  const removed = useRef<{ id: string; index: number } | null>(null);
  useEffect(() => {
    const gone = removed.current;
    if (!gone || items.some(({ id }) => id === gone.id)) return;
    removed.current = null;
    // Si mientras tanto se fue a otro lado, se queda ahí.
    if (document.activeElement && document.activeElement !== document.body) return;
    const rows = sectionRef.current?.querySelectorAll<HTMLElement>("li > button") ?? [];
    const next = rows[Math.min(gone.index, rows.length - 1)] ?? sectionRef.current?.querySelector<HTMLElement>("[data-add-to-meal]");
    next?.focus();
  }, [items]);
  return {
    sectionRef,
    onRemove: (id: string) => {
      removed.current = { id, index: items.findIndex((item) => item.id === id) };
    },
  };
}

type RowProps = {
  templateId: string;
  item: MealItemView;
  where: string;
  open: boolean;
  onToggle: () => void;
  onRemove: (id: string) => void;
};

const STEPPER =
  "gap-0 rounded-full bg-background p-0.5 shadow-card max-lg:bg-secondary max-lg:shadow-none [&_button]:size-8 [&_button]:bg-transparent [&_button:hover]:bg-muted [&_button_svg]:size-[0.9375rem] [&>span]:min-w-24 [&>span]:px-1 [&>span]:text-callout [&>span]:font-normal max-lg:[&_button]:size-11 [@media(pointer:coarse)]:[&_button]:size-11";

/** Porciones de una receta: todo sigue al valor optimista, así la respuesta al "+" es inmediata. */
function RecipeRow({ recipe, ...props }: RowProps & { recipe: RecipeItemView }) {
  const { templateId, item } = props;
  const { portions, change } = useRecipePortions("template", templateId, item.id, recipe.portions);
  const household = recipe.portionHousehold?.trim();
  return (
    <ItemRow
      {...props}
      photo={recipe.photoId ? (
        <RecipePhoto photoUrl={recipePhotoUrl(recipe.photoId, "panel")} type={recipe.type} alt="" sizes="28px" className="size-7 w-7 shrink-0 rounded-md" />
      ) : null}
      detail={[
        RECIPE_PICKER_TEXT.itemBadge,
        household ? `1 porción = ${household}` : null,
        recipe.status === "ARCHIVED" ? RECIPE_PICKER_TEXT.archivedBadge : null,
        recipe.macrosIncomplete ? RECIPE_PICKER_TEXT.macrosIncomplete : null,
        item.notes,
      ]}
      amount={formatPortions(portions)}
      stepper={<PortionStepper value={portions} onChange={change} recipeName={recipe.name} className={STEPPER} />}
      macros={item.macros && recipe.portions > 0 ? scaleMacros(item.macros, portions / recipe.portions) : null}
      breakdown={null}
    />
  );
}

function MeasureRow({ measure, ...props }: RowProps & { measure: MeasureItemView }) {
  const { templateId, item } = props;
  const name = itemLabel(item);
  const { qty, change, pending } = useMeasureItemQty("template", templateId, item.id, measure.qty);
  // Mientras la cantidad optimista no es la guardada, los gramos y el desglose del servidor son viejos.
  const stale = pending || qty !== measure.qty;
  const grams = stale || item.quantityGrams === null ? measureItemGrams(qty, measure.gramsPerUnit) : Number(item.quantityGrams);
  return (
    <ItemRow
      {...props}
      detail={[measureAmountText(qty, measure), item.notes]}
      amount={formatGrams(grams)}
      stepper={
        <StepperControl
          value={qty}
          onChange={change}
          canDecrement={qty > MEASURE_QTY_MIN}
          canIncrement={qty < MEASURE_QTY_MAX}
          step={(direction) => stepMeasureQty(qty, direction)}
          format={(value) => measureAmountText(value, measure)}
          groupLabel={MEASURE_TEXT.qtyGroupAria.replace("{food}", name)}
          minusLabel={measureStepperAriaLabel(-1, name)}
          plusLabel={measureStepperAriaLabel(1, name)}
          className={STEPPER}
        />
      }
      macros={stale && item.macros && measure.qty > 0 ? scaleMacros(item.macros, qty / measure.qty) : item.macros}
      breakdown={stale ? null : item.kcalBreakdown}
    />
  );
}

/** En el medio del renglón: "Con cáscara" → "con cáscara", pero una sigla queda como está. */
const inline = (text: string) => (/^\p{Lu}\p{Lu}/u.test(text) ? text : text.charAt(0).toLocaleLowerCase("es-AR") + text.slice(1));

/** En reposo: qué, cuánto y sus kcal. Tocarlo lo abre con sus macros, la cantidad y «Quitar»; tocarlo de nuevo o Escape lo cierra. */
function ItemRow({
  templateId,
  item,
  where,
  open,
  onToggle,
  onRemove,
  photo,
  detail,
  amount,
  stepper,
  macros,
  breakdown,
}: RowProps & {
  photo?: ReactNode;
  detail: (string | null)[];
  amount: string | null;
  stepper?: ReactNode;
  macros: Macros | null;
  breakdown: AtwaterBreakdown | null;
}) {
  const toolsId = useId();
  const name = itemLabel(item);
  const aside = detail.filter((part): part is string => Boolean(part)).map(inline).join(", ");

  function onKeyDown(event: KeyboardEvent<HTMLLIElement>) {
    if (event.key !== "Escape" || !open || event.defaultPrevented) return;
    onToggle();
    event.currentTarget.querySelector("button")?.focus();
  }

  return (
    <li onKeyDown={onKeyDown} className={cn("rounded-2xl transition-colors duration-release ease-out-soft", open && "bg-muted max-lg:bg-background")}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={toolsId}
        onClick={onToggle}
        className={cn(
          "press-none group/line grid min-h-11 w-full grid-cols-[minmax(0,1fr)_auto_3rem_calc(var(--edge)+0.75rem)] items-baseline gap-x-2 rounded-2xl py-[0.6875rem] pl-3 text-left tabular-nums focus-visible:-outline-offset-2 lg:min-h-10 lg:grid-cols-[minmax(0,1fr)_auto_4rem_calc(var(--edge)+0.75rem)] lg:py-[0.5625rem]",
          !open && "hover:bg-muted max-lg:hover:bg-background",
        )}
      >
        <span className={cn("flex min-w-0 gap-2.5", photo && "items-center")}>
          {photo}
          <span className={cn("min-w-0 [overflow-wrap:anywhere]", !open && "line-clamp-3")}>
            {name}
            {aside ? <span className="text-muted-foreground"> {aside}</span> : null}
          </span>
        </span>
        <span className="whitespace-nowrap text-muted-foreground">{amount}</span>
        <span className="whitespace-nowrap text-right">
          {macros ? formatPlanKcal(macros.kcal) : <span className="text-subheadline text-muted-foreground">sin kcal</span>}
          {macros ? <span className="sr-only"> kcal</span> : null}
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.75}
          // Con mouse aparece al apuntar; con el dedo está siempre: dice que el renglón se abre.
          className={cn(
            "size-4 self-center justify-self-center text-muted-foreground transition-[transform,opacity] duration-release ease-out-soft motion-reduce:transition-opacity",
            "[@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/line:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-visible/line:opacity-100 [@media(any-pointer:coarse)]:!opacity-100",
            open && "rotate-180 !opacity-100",
          )}
        />
      </button>
      <div
        id={toolsId}
        inert={!open}
        className={cn(
          "grid transition-[grid-template-rows,visibility] duration-[250ms] ease-out-soft motion-reduce:transition-none",
          open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-3 pb-2 pt-0.5">
            {stepper}
            <form action={deleteTemplateMealItemAction} onSubmit={() => onRemove(item.id)} className="ml-auto">
              <input type="hidden" name="itemId" value={item.id} />
              <input type="hidden" name="templateId" value={templateId} />
              <SubmitButton variant="ghost" pendingLabel="Quitando…" aria-label={`Quitar ${name} de ${where}`} className={cn(QUIET_BUTTON, "px-4")}>
                {RECIPE_PICKER_TEXT.remove}
              </SubmitButton>
            </form>
          </div>
          {macros ? <ItemMacros name={name} macros={macros} breakdown={breakdown} /> : null}
        </div>
      </div>
    </li>
  );
}
