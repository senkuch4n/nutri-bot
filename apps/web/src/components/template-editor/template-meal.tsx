"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, m, useIsPresent } from "motion/react";
import {
  MEASURE_QTY_MAX, MEASURE_QTY_MIN, MEASURE_TEXT, RECIPE_PICKER_TEXT, WEEKDAY_LABELS, formatGrams, formatPlanKcal, formatPortions, hasAlcohol,
  itemsForDay, measureAmountText, measureStepperAriaLabel, stepMeasureQty, type MealMode, type PlanMealShape, type Weekday,
} from "@nutri-bot/core";
import { deleteTemplateMealAction } from "@/app/(panel)/plantillas/actions";
import { itemShares, type TemplateItem, type TemplateMeal as TemplateMealView } from "@/app/(panel)/plantillas/template-view";
import { ALCOHOL, MACROS } from "@/components/plan-shape/plan-columns";
import { PortionStepper } from "@/components/recipe-picker/portion-stepper";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { StepperControl } from "@/components/stepper-control";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/components/ui";
import { itemLabel } from "@/components/weekly-menu/labels";
import { MealCardMenu } from "@/components/weekly-menu/meal-card-menu";
import { recipePhotoUrl } from "@/lib/recipe-view";
import { AddToMeal, QUIET_BUTTON } from "./add-to-meal";
import { EnergyBar, RollingNumber, Swap, rowDelay, useOpenHeight, type Side } from "./energy-motion";
import { ItemMacros } from "./item-macros";

interface TemplateMealProps {
  templateId: string;
  meal: TemplateMealView;
  shape: PlanMealShape;
  /** Día elegido de una semana; null si la plantilla es un solo día. */
  day: Weekday | null;
  weekly: boolean;
  /** De qué lado llega, y si la está llevando la mano (Swap). */
  from: Side;
  live: boolean;
  /** Su columna ya dice de cuántas a cuántas kcal van las opciones. */
  rangeAbove: boolean;
  isFirst: boolean;
  isLast: boolean;
  onQuantity: (item: TemplateItem, quantity: number) => void;
  onRemove: (formData: FormData) => Promise<void>;
  onAddRecipe: () => void;
  onModeChanged: (mode: MealMode) => void;
}

const isPerDay = ({ meal, day }: Pick<TemplateMealProps, "meal" | "day">) => meal.mode === "PER_DAY" && day !== null;

/**
 * La comida elegida: sale del piso de su columna, que ya dice su nombre y sus kcal. Sus macros están siempre en el mismo lugar y
 * ruedan de una comida a otra; debajo, cada alimento es una barra de la comida como cada comida lo es del día.
 */
export function TemplateMeal(props: TemplateMealProps) {
  const { templateId, meal, shape, day, from, live, isFirst, isLast, onModeChanged } = props;
  const where = isPerDay(props) ? `${meal.name} del ${WEEKDAY_LABELS[day!].lower}` : meal.name;
  return (
    <section id={`meal-${meal.id}`} tabIndex={-1} aria-label={where} className="scroll-mt-20 outline-none [container-type:inline-size] lg:scroll-mt-6">
      <h2 className="sr-only">{where}</h2>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0 pt-1.5">
          <MealMacros shape={shape} />
        </div>
        <div className="-mr-2.5 shrink-0 [&>button]:size-9 [&>button]:rounded-full [&_svg]:!size-[1.125rem]">
          <MealCardMenu
            key={meal.id}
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
      </header>
      {/* Una comida que es igual todos los días no cambia al pasar de un día a otro. */}
      <Swap id={isPerDay(props) ? `${meal.id}-${day}` : meal.id} from={from} live={live}>
        <MealFoods {...props} where={where} />
      </Swap>
    </section>
  );
}

function MealFoods({ templateId, meal, shape, day, weekly, rangeAbove, where, onQuantity, onRemove, onAddRecipe }: TemplateMealProps & { where: string }) {
  const [openItem, setOpenItem] = useState<string | null>(null);
  const items = day ? itemsForDay(meal, day) : meal.items;
  const perDay = isPerDay({ meal, day });
  const { foodsRef, onLeave } = useFocusAfterRemove(items);
  // Una comida se reparte entre sus alimentos; de una lista para elegir se come uno, y se comparan entre ellos.
  const whole = meal.isOptions ? Math.max(0, ...items.map(({ macros }) => macros?.kcal ?? 0)) : (shape.kcal ?? 0);

  return (
    <div ref={foodsRef}>
      <MealNote meal={meal} shape={shape} weekly={weekly} rangeAbove={rangeAbove} />
      <ul className="-mx-5 mt-2 empty:hidden lg:-mx-6">
        <AnimatePresence initial={false}>
          {items.map((item, i) => (
            <ItemRow
              key={item.id}
              templateId={templateId}
              item={item}
              where={where}
              whole={whole}
              isShare={!meal.isOptions}
              delay={rowDelay(i)}
              open={openItem === item.id}
              onToggle={() => setOpenItem((id) => (id === item.id ? null : item.id))}
              onQuantity={(quantity) => onQuantity(item, quantity)}
              onRemove={async (formData) => {
                onLeave(item.id);
                await onRemove(formData);
              }}
            />
          ))}
        </AnimatePresence>
      </ul>
      {items.length === 0 ? <p className="py-2 text-body-lg text-muted-foreground">Sin alimentos todavía</p> : null}

      <AddToMeal
        mealId={meal.id}
        templateId={templateId}
        weekday={perDay ? day! : ""}
        where={where}
        submitLabel={perDay ? `Agregar al ${WEEKDAY_LABELS[day!].lower}` : "Agregar"}
        onAddRecipe={onAddRecipe}
      />
    </div>
  );
}

/** De qué está hecha la comida, con el nombre de cada verde. Siempre acá, sea cual sea el alto de su columna. */
function MealMacros({ shape }: { shape: PlanMealShape }) {
  const { macros, alcohol } = shape;
  if (!macros) return null;
  const parts: { label: string; color: string; grams: number }[] = MACROS.map(({ key: macro, label, color }) => ({ label, color, grams: macros[macro] }));
  if (hasAlcohol(shape)) parts.push({ label: "Alcohol", color: ALCOHOL, grams: alcohol });
  return (
    <dl className="flex flex-wrap gap-x-5 gap-y-2 text-callout tabular-nums [@container_(min-width:36rem)]:gap-x-6 [@container_(min-width:36rem)]:text-body">
      {parts.map(({ label, color, grams }) => (
        <div key={label} className="[@container_(min-width:36rem)]:flex [@container_(min-width:36rem)]:items-baseline [@container_(min-width:36rem)]:gap-1.5">
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full [forced-color-adjust:none]" style={{ background: color }} />
            {label}
          </dt>
          <dd className="text-body-lg font-medium [@container_(min-width:36rem)]:text-body [@container_(min-width:36rem)]:font-medium">
            <RollingNumber value={grams} /> g
          </dd>
        </div>
      ))}
    </dl>
  );
}

function MealNote({ meal, shape, weekly, rangeAbove }: { meal: TemplateMealView; shape: PlanMealShape; weekly: boolean; rangeAbove: boolean }) {
  const { range, kcal } = shape;
  const notes: string[] = [];
  if (meal.isOptions) {
    if (range && rangeAbove) notes.push(`Elegí una. Al día suma el promedio, ${formatPlanKcal(kcal ?? 0)} kcal.`);
    else if (range) notes.push(`Elegí una, de ${formatPlanKcal(range.min)} a ${formatPlanKcal(range.max)} kcal. Al día suma el promedio.`);
    else notes.push("Elegí una.");
  }
  if (weekly && meal.mode === "EVERY_DAY") notes.push("Igual todos los días.");
  if (shape.partial) notes.push("Suma parcial: algo no tiene kcal.");
  if (notes.length === 0) return null;
  return <p className="text-pretty text-callout text-muted-foreground">{notes.join(" ")}</p>;
}

/** Al quitar un alimento el foco se iría con su renglón: pasa al que ocupa su lugar, al anterior o a «Agregar». */
function useFocusAfterRemove(items: readonly TemplateItem[]) {
  const foodsRef = useRef<HTMLDivElement>(null);
  const removed = useRef<{ id: string; index: number } | null>(null);
  useEffect(() => {
    const gone = removed.current;
    const foods = foodsRef.current;
    if (!gone || !foods || items.some(({ id }) => id === gone.id)) return;
    removed.current = null;
    // El que se va sigue a la vista mientras se cierra. Si mientras tanto el foco se fue a otro lado, se queda ahí.
    const active = document.activeElement;
    const row = (id: string) => foods.querySelector<HTMLElement>(`[data-item="${CSS.escape(id)}"]`);
    if (active && active !== document.body && !row(gone.id)?.contains(active)) return;
    const next = items[Math.min(gone.index, items.length - 1)];
    (next ? row(next.id)?.querySelector("button") : foods.querySelector<HTMLElement>("[data-add-to-meal]"))?.focus({ preventScroll: true });
  }, [items]);
  return {
    foodsRef,
    onLeave: (id: string) => {
      removed.current = { id, index: items.findIndex((item) => item.id === id) };
    },
  };
}

const STEPPER =
  "gap-0 rounded-full bg-background p-0.5 shadow-card max-lg:bg-secondary max-lg:shadow-none [&_button]:size-8 [&_button]:bg-transparent [&_button:hover]:bg-muted [&_button_svg]:size-[0.9375rem] [&>span]:min-w-24 [&>span]:px-1 [&>span]:text-callout [&>span]:font-medium max-lg:[&_button]:size-11 [@media(pointer:coarse)]:[&_button]:size-11";

/** Lo que cambia según qué es: cuánto hay, cómo se cambia y qué más conviene saber. */
function describeItem(item: TemplateItem, name: string, onQuantity: (quantity: number) => void) {
  const { recipe, measure, notes } = item;
  const grams = item.quantityGrams ? formatGrams(Number(item.quantityGrams)) : null;
  if (recipe) {
    const household = recipe.portionHousehold?.trim();
    return {
      photo: recipe.photoId ? (
        <RecipePhoto photoUrl={recipePhotoUrl(recipe.photoId, "panel")} type={recipe.type} alt="" sizes="40px" className="size-10 w-10 shrink-0 rounded-lg" />
      ) : null,
      about: [
        formatPortions(recipe.portions),
        RECIPE_PICKER_TEXT.itemBadge,
        household ? `1 porción = ${household}` : null,
        recipe.status === "ARCHIVED" ? RECIPE_PICKER_TEXT.archivedBadge : null,
        recipe.macrosIncomplete ? RECIPE_PICKER_TEXT.macrosIncomplete : null,
        notes,
      ],
      stepper: <PortionStepper value={recipe.portions} onChange={onQuantity} recipeName={recipe.name} className={STEPPER} />,
    };
  }
  if (measure) {
    return {
      photo: null,
      about: [measureAmountText(measure.qty, measure), grams, notes],
      stepper: (
        <StepperControl
          value={measure.qty}
          onChange={onQuantity}
          canDecrement={measure.qty > MEASURE_QTY_MIN}
          canIncrement={measure.qty < MEASURE_QTY_MAX}
          step={(direction) => stepMeasureQty(measure.qty, direction)}
          format={(value) => measureAmountText(value, measure)}
          groupLabel={MEASURE_TEXT.qtyGroupAria.replace("{food}", name)}
          minusLabel={measureStepperAriaLabel(-1, name)}
          plusLabel={measureStepperAriaLabel(1, name)}
          className={STEPPER}
        />
      ),
    };
  }
  return { photo: null, about: [grams, notes], stepper: null };
}

/** En el medio del renglón: "Con cáscara" → "con cáscara", pero una sigla queda como está. */
const inline = (text: string) => (/^\p{Lu}\p{Lu}/u.test(text) ? text : text.charAt(0).toLocaleLowerCase("es-AR") + text.slice(1));

/** En reposo: qué, cuánto y cuánto pesa. Tocarlo lo abre con la cantidad, «Quitar» y sus macros; tocarlo de nuevo o Escape lo cierra. */
function ItemRow({
  templateId,
  item,
  where,
  whole,
  isShare,
  delay,
  open,
  onToggle,
  onQuantity,
  onRemove,
}: {
  templateId: string;
  item: TemplateItem;
  where: string;
  /** Las kcal que llenan la barra. */
  whole: number;
  /** La barra es una parte de la comida (y no una de varias opciones). */
  isShare: boolean;
  delay: number;
  open: boolean;
  onToggle: () => void;
  onQuantity: (quantity: number) => void;
  onRemove: (formData: FormData) => Promise<void>;
}) {
  const toolsId = useId();
  const present = useIsPresent();
  const height = useOpenHeight();
  const name = itemLabel(item);
  const { macros } = item;
  const { photo, about, stepper } = describeItem(item, name, onQuantity);
  const detail = about.filter((part): part is string => Boolean(part)).map(inline).join(", ");
  const amount = macros && whole > 0 ? macros.kcal / whole : 0;

  function onKeyDown(event: KeyboardEvent<HTMLLIElement>) {
    if (event.key !== "Escape" || !open || event.defaultPrevented) return;
    onToggle();
    event.currentTarget.querySelector("button")?.focus();
  }

  return (
    <m.li
      data-item={item.id}
      inert={!present}
      onKeyDown={onKeyDown}
      initial={height.shut}
      animate={height.open}
      exit={height.shut}
      transition={height.transition}
      className={cn("overflow-clip rounded-2xl transition-colors duration-release ease-out-soft", open && "bg-muted max-lg:bg-background")}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={toolsId}
        onClick={onToggle}
        className={cn(
          "press-none group/line relative grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 rounded-2xl px-5 py-2.5 text-left tabular-nums focus-visible:-outline-offset-2 lg:px-6",
          "[@container_(min-width:36rem)]:grid-cols-[minmax(0,1fr)_36%_5.5rem] [@container_(min-width:36rem)]:gap-x-6",
          !open && "hover:bg-muted max-lg:hover:bg-background",
        )}
      >
        <span className="flex min-w-0 items-center gap-3">
          {photo}
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className={cn("block text-body-lg", !open && "line-clamp-3")}>{name}</span>
            {detail ? <span className="block text-callout text-muted-foreground"><span className="sr-only">, </span>{detail}</span> : null}
          </span>
        </span>
        {macros ? (
          <EnergyBar
            amount={amount}
            shares={itemShares(item)}
            delay={delay}
            className="[@container_(max-width:35.99rem)]:order-last [@container_(max-width:35.99rem)]:col-span-2 [@container_(max-width:35.99rem)]:mt-2 [@container_(max-width:35.99rem)]:h-2"
          />
        ) : (
          <span className="hidden [@container_(min-width:36rem)]:block" />
        )}
        <span className="whitespace-nowrap text-right">
          <span className="sr-only">, </span>
          {macros ? (
            <>
              <span className="text-title-3 font-medium">
                <RollingNumber value={macros.kcal} />
              </span>
              <span className="text-callout text-muted-foreground"> kcal</span>
              {isShare && amount > 0 ? <span className="sr-only">, {Math.round(amount * 100)} % de la comida</span> : null}
            </>
          ) : (
            <span className="text-callout text-muted-foreground">sin kcal</span>
          )}
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={1.75}
          // Con mouse aparece al apuntar, en el margen: la cifra queda en línea con la última columna. Con el dedo está siempre.
          className={cn(
            "absolute right-[0.1875rem] size-3.5 text-muted-foreground transition-[transform,opacity] duration-release ease-out-soft motion-reduce:transition-opacity",
            "[@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover/line:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-focus-visible/line:opacity-100 [@media(any-pointer:coarse)]:!opacity-100",
            "lg:right-[0.3125rem]",
            open && "rotate-180 !opacity-100",
          )}
        />
      </button>
      <m.div id={toolsId} inert={!open} initial={false} animate={open ? height.open : height.shut} transition={height.transition} className="overflow-clip">
        <div className="px-5 pb-3 lg:px-6">
          <div className="flex items-center justify-between gap-2 pb-2">
            {stepper}
            <form action={onRemove} className="ml-auto">
              <input type="hidden" name="itemId" value={item.id} />
              <input type="hidden" name="templateId" value={templateId} />
              <SubmitButton variant="ghost" pendingLabel="Quitando…" aria-label={`Quitar ${name} de ${where}`} className={cn(QUIET_BUTTON, "-mr-4 px-4")}>
                {RECIPE_PICKER_TEXT.remove}
              </SubmitButton>
            </form>
          </div>
          {macros ? <ItemMacros name={name} macros={macros} breakdown={item.kcalBreakdown} /> : null}
        </div>
      </m.div>
    </m.li>
  );
}
