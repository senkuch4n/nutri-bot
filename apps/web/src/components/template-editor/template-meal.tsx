"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import {
  RECIPE_PICKER_TEXT, WEEKDAY_LABELS, formatGrams, formatPlanKcal, itemsForDay, mealTotalForDay, measureItemGrams, openPickerAriaLabel,
  scaleMacros, type AtwaterBreakdown, type Macros, type MealMode, type Weekday,
} from "@nutri-bot/core";
import {
  addTemplateMealItemAction, deleteTemplateMealAction, deleteTemplateMealItemAction,
} from "@/app/(panel)/plantillas/actions";
import { AddFoodForm } from "@/components/food-measures/add-food-form";
import { MeasureQtyStepper } from "@/components/food-measures/measure-qty-stepper";
import type { MeasureItemView } from "@/components/food-measures/types";
import { useMeasureItemQty } from "@/components/food-measures/use-measure-item-qty";
import { TextItemLabel, type MealItemView, type MealView } from "@/components/meals-editor";
import { PortionStepper } from "@/components/recipe-picker/portion-stepper";
import type { RecipeItemView } from "@/components/recipe-picker/types";
import { useRecipePortions } from "@/components/recipe-picker/use-recipe-item-actions";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { SubmitButton } from "@/components/submit-button";
import { Button, cn } from "@/components/ui";
import { itemLabel } from "@/components/weekly-menu/labels";
import { MealCardMenu } from "@/components/weekly-menu/meal-card-menu";
import { recipePhotoUrl } from "@/lib/recipe-view";
import { ItemKcal } from "./item-kcal";

/** Acción secundaria dentro del texto: en verde, sin fondo. */
export const QUIET_BUTTON =
  "-ml-2.5 rounded-full px-2.5 text-[var(--brand)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand)] pressed:bg-[var(--brand-soft)] more-contrast:underline max-lg:h-11";

/** Los − y + de siempre, juntos en una píldora: con mouse más chicos, con el dedo de 44 px. */
const STEPPER =
  "gap-0 rounded-full bg-secondary [&_button]:size-8 [&_button]:bg-transparent [&_button:hover]:bg-fill-hover [&_button_svg]:size-3.5 [&>span]:text-subheadline [&>span]:font-normal max-lg:[&_button]:size-11 [@media(pointer:coarse)]:[&_button]:size-11";

/** Una comida de la plantilla: sus alimentos como renglones, y cómo agregar más. */
export function TemplateMeal({
  templateId,
  meal,
  day,
  weekly,
  isFirst,
  isLast,
  onAddRecipe,
  onModeChanged,
}: {
  templateId: string;
  meal: MealView;
  /** Día elegido de una semana; null si la plantilla es un solo día. */
  day: Weekday | null;
  weekly: boolean;
  isFirst: boolean;
  isLast: boolean;
  onAddRecipe: () => void;
  onModeChanged: (mode: MealMode) => void;
}) {
  const [adding, setAdding] = useState(false);
  const addId = useId();
  const addRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (adding) addRef.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
  }, [adding]);

  const perDay = meal.mode === "PER_DAY" && day !== null;
  const items = day ? itemsForDay(meal, day) : meal.items;
  const where = perDay ? `${meal.name} del ${WEEKDAY_LABELS[day].lower}` : meal.name;
  const weekday = perDay ? day : "";

  return (
    <section id={`meal-${meal.id}`} aria-label={where} className="scroll-mt-44 pb-2 pt-3 lg:scroll-mt-14">
      <header className="grid grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-2">
        <h2 className="text-title-3 font-medium [overflow-wrap:anywhere]">{meal.name}</h2>
        <MealKcal meal={meal} day={day ?? "MON"} />
        <div className="col-start-3 [&>button]:rounded-full [&>button]:text-muted-foreground">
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
        <MealNote meal={meal} items={items} day={day ?? "MON"} weekly={weekly} />
      </header>

      {items.length > 0 ? (
        <ul>
          {items.map((item) => {
            const props = { templateId, item, where };
            if (item.recipe) return <RecipeRow key={item.id} {...props} recipe={item.recipe} />;
            if (item.measure) return <MeasureRow key={item.id} {...props} measure={item.measure} />;
            return (
              <ItemRow
                key={item.id}
                {...props}
                detail={item.notes}
                amount={item.quantityGrams ? formatGrams(Number(item.quantityGrams)) : null}
                macros={item.macros}
                breakdown={item.kcalBreakdown}
              />
            );
          })}
        </ul>
      ) : (
        <p className="py-1.5 text-callout text-muted-foreground">Sin alimentos todavía</p>
      )}

      <div className="flex flex-wrap items-center gap-x-4">
        <Button
          variant="ghost"
          className={QUIET_BUTTON}
          aria-label={openPickerAriaLabel(
            meal.name,
            !weekly ? { kind: "PLAN" } : perDay ? { kind: "DAYS", focusDay: day, days: [day] } : { kind: "EVERY_DAY" },
          )}
          onClick={onAddRecipe}
        >
          <Plus aria-hidden />
          {RECIPE_PICKER_TEXT.openButton}
        </Button>
        <Button
          variant="ghost"
          className={QUIET_BUTTON}
          aria-expanded={adding}
          aria-controls={adding ? addId : undefined}
          onClick={() => setAdding((open) => !open)}
        >
          <Plus aria-hidden className={cn("transition-transform duration-release ease-out-soft motion-reduce:transition-none", adding && "rotate-45")} />
          Agregar alimento
        </Button>
      </div>
      {adding ? (
        <div
          ref={addRef}
          id={addId}
          className="mb-2 mt-1.5 animate-rise-in rounded-2xl bg-muted px-4 pb-4 pt-px max-lg:bg-background more-contrast:border more-contrast:border-input motion-reduce:animate-fade-in [&>form>h3]:sr-only [&>form]:mt-0"
        >
          {/* key por día: al cambiar de día no se arrastra lo tipeado. */}
          <AddFoodForm
            key={weekday}
            mealId={meal.id}
            ownerField="templateId"
            ownerId={templateId}
            weekday={weekday}
            submitLabel={perDay ? `Agregar al ${WEEKDAY_LABELS[day].lower}` : "Agregar"}
            addItemAction={addTemplateMealItemAction}
          />
        </div>
      ) : null}
    </section>
  );
}

function MealKcal({ meal, day }: { meal: MealView; day: Weekday }) {
  const items = itemsForDay(meal, day);
  if (items.length === 0) return null;
  const unit = "text-subheadline font-normal text-muted-foreground";
  if (!items.some((item) => item.macros)) return <p className={unit}>Sin kcal</p>;
  const { macros, optionsRange } = mealTotalForDay(meal, day);
  const [min, max] = optionsRange ? [formatPlanKcal(optionsRange.minKcal), formatPlanKcal(optionsRange.maxKcal)] : [];
  return (
    <p className="whitespace-nowrap text-title-3 font-medium tabular-nums">
      {min !== undefined ? (min === max ? min : `${min} a ${max}`) : formatPlanKcal(macros.kcal)}
      <span className={unit}> kcal</span>
    </p>
  );
}

/** Lo que hay que saber de la comida: si es para elegir, si vale para todos los días y qué no cuenta la suma. */
function MealNote({ meal, items, day, weekly }: { meal: MealView; items: MealItemView[]; day: Weekday; weekly: boolean }) {
  const counted = items.filter((item) => item.macros).length;
  const unknown = items.length - counted;
  const parts = [
    meal.isOptions
      ? `Elegí una.${counted > 0 ? ` Al día suma el promedio: ${formatPlanKcal(mealTotalForDay(meal, day).macros.kcal)} kcal.` : ""}`
      : null,
    weekly && meal.mode === "EVERY_DAY" ? "Igual todos los días." : null,
    counted > 0 && unknown > 0 ? (unknown === 1 ? "Un ítem no tiene kcal." : `${unknown} ítems no tienen kcal.`) : null,
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="col-span-3 text-pretty text-callout text-muted-foreground">{parts.join(" ")}</p>;
}

type RowProps = { templateId: string; item: MealItemView; where: string };

/** Porciones de una receta: los macros siguen al valor optimista, así la respuesta al "+" es inmediata. */
function RecipeRow({ recipe, ...props }: RowProps & { recipe: RecipeItemView }) {
  const { templateId, item } = props;
  const { portions, change } = useRecipePortions("template", templateId, item.id, recipe.portions);
  const household = recipe.portionHousehold?.trim();
  return (
    <ItemRow
      {...props}
      photo={recipe.photoId ? (
        <RecipePhoto photoUrl={recipePhotoUrl(recipe.photoId, "panel")} type={recipe.type} alt="" sizes="40px" className="size-10 w-10 shrink-0 rounded-md" />
      ) : null}
      detail={[
        RECIPE_PICKER_TEXT.itemBadge,
        household ? `1 porción = ${household}` : null,
        recipe.status === "ARCHIVED" ? RECIPE_PICKER_TEXT.archivedBadge : null,
        recipe.macrosIncomplete ? RECIPE_PICKER_TEXT.macrosIncomplete : null,
        item.notes,
      ].filter(Boolean).join(" · ")}
      amount={<PortionStepper value={portions} onChange={change} recipeName={recipe.name} className={STEPPER} />}
      macros={item.macros && recipe.portions > 0 ? scaleMacros(item.macros, portions / recipe.portions) : null}
      breakdown={null}
    />
  );
}

function MeasureRow({ measure, ...props }: RowProps & { measure: MeasureItemView }) {
  const { templateId, item } = props;
  const { qty, change, pending } = useMeasureItemQty("template", templateId, item.id, measure.qty);
  // Mientras la cantidad optimista no es la guardada, los gramos y el desglose del servidor son viejos.
  const stale = pending || qty !== measure.qty;
  const grams = stale || item.quantityGrams === null ? measureItemGrams(qty, measure.gramsPerUnit) : Number(item.quantityGrams);
  return (
    <ItemRow
      {...props}
      detail={item.notes}
      amount={
        <>
          <MeasureQtyStepper value={qty} onChange={change} foodName={itemLabel(item)} className={cn(STEPPER, "bg-transparent [&>span]:min-w-6 group-hover/item:bg-secondary group-focus-within/item:bg-secondary max-lg:-ml-3 [@container_(max-width:33.99rem)]:-ml-2")} />
          <span className="text-subheadline">{qty <= 1 ? measure.name : measure.plural}</span>
          <span>{formatGrams(grams)}</span>
        </>
      }
      macros={stale && item.macros && measure.qty > 0 ? scaleMacros(item.macros, qty / measure.qty) : item.macros}
      breakdown={stale ? null : item.kcalBreakdown}
    />
  );
}

/** Nombre, cantidad, kcal y quitar en un renglón; con poco ancho, la cantidad pasa abajo del nombre. */
function ItemRow({
  templateId,
  item,
  where,
  photo,
  detail,
  amount,
  macros,
  breakdown,
}: RowProps & { photo?: ReactNode; detail: string | null; amount: ReactNode; macros: Macros | null; breakdown: AtwaterBreakdown | null }) {
  const name = itemLabel(item);
  return (
    <li className="group/item grid min-h-10 grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-2 py-1 tabular-nums [@container_(min-width:34rem)]:grid-cols-[minmax(0,1fr)_auto_5rem_2.75rem]">
      <div className={cn("col-start-1 row-start-1 flex min-w-0 items-center gap-3", !amount && "[@container_(min-width:34rem)]:col-span-2")}>
        {photo}
        <div className="min-w-0">
          {item.foodId || item.recipe ? <p className="break-words">{name}</p> : <TextItemLabel text={name} className="text-body" />}
          {detail ? <p className="text-pretty text-subheadline text-muted-foreground">{detail}</p> : null}
        </div>
      </div>
      {amount ? (
        <div className="col-span-2 col-start-1 row-start-2 flex flex-wrap items-center gap-x-2.5 text-muted-foreground [@container_(min-width:34rem)]:col-span-1 [@container_(min-width:34rem)]:col-start-2 [@container_(min-width:34rem)]:row-start-1 [@container_(min-width:34rem)]:justify-end">
          {amount}
        </div>
      ) : null}
      <div className="col-start-2 row-start-1 text-right [@container_(min-width:34rem)]:col-start-3">
        <ItemKcal name={name} macros={macros} breakdown={breakdown} />
      </div>
      <form
        action={deleteTemplateMealItemAction}
        className={cn("col-start-3 row-start-1 flex justify-end [@container_(min-width:34rem)]:col-start-4", amount && "row-span-2 [@container_(min-width:34rem)]:row-span-1")}
      >
        <input type="hidden" name="itemId" value={item.id} />
        <input type="hidden" name="templateId" value={templateId} />
        <SubmitButton
          variant="ghost"
          size="icon"
          aria-label={`Quitar ${name} de ${where}`}
          // Con mouse espera a que se apunte el renglón, y sin verse no se puede tocar. Si algún puntero es el dedo
          // (también en una notebook táctil) o con el foco del teclado, está a la vista.
          className="size-11 rounded-full text-muted-foreground aria-busy:opacity-100 aria-busy:[&>svg:last-child]:hidden [@media(hover:hover)_and_(pointer:fine)]:pointer-events-none [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:focus-visible:pointer-events-auto [@media(hover:hover)_and_(pointer:fine)]:focus-visible:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover/item:pointer-events-auto [@media(hover:hover)_and_(pointer:fine)]:group-hover/item:opacity-100 lg:[@media(pointer:fine)]:size-8 [@media(any-pointer:coarse)]:!pointer-events-auto [@media(any-pointer:coarse)]:!size-11 [@media(any-pointer:coarse)]:!opacity-100"
        >
          <X aria-hidden />
        </SubmitButton>
      </form>
    </li>
  );
}
