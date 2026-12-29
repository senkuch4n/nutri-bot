"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "motion/react";
import { WEEKDAY_LABELS, formatPlanKcal, itemsForDay, type MealMode, type PlanMealShape, type Weekday } from "@nutri-bot/core";
import { mealText, servingOn, type MenuMeal } from "@/app/(panel)/plantillas/menu-view";
import type { TemplateItem, TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { renameMealAction } from "@/app/(panel)/weekly-menu-actions";
import { NumericText } from "@/components/numeric-text";
import { MealCardMenu } from "@/components/weekly-menu/meal-card-menu";
import { notify } from "@/lib/notify";
import { useTrackSave } from "@/lib/track-save";
import { AddFood } from "./add-food";
import { EditFood } from "./edit-food";
import { FoodRow } from "./food-row";
import { InlineText } from "./inline-text";
import { useMenuOwner } from "./menu-owner";
import { useDraft } from "./use-draft";

interface EditMealProps {
  meal: TemplateMeal;
  /** La misma comida, como se lee. */
  view: MenuMeal;
  shape: PlanMealShape;
  /** Día elegido de una semana; null si el menú es un solo día. */
  day: Weekday | null;
  isFirst: boolean;
  isLast: boolean;
  onQuantity: (item: TemplateItem, quantity: number) => void;
  onRemove: (itemId: string) => void;
  onModeChanged: (mode: MealMode) => void;
  /** Si las recetas se eligen en otro lado (ver AddFood). */
  onAddRecipe?: () => void;
}

/** Una comida, en el mismo lugar en que se lee, con todo lo que se le puede cambiar. */
export function EditMeal({ meal, view, shape, day, isFirst, isLast, onQuantity, onRemove, onModeChanged, onAddRecipe }: EditMealProps) {
  const track = useTrackSave();
  const owner = useMenuOwner();
  const perDay = meal.mode === "PER_DAY" && day !== null;
  const where = perDay ? `${meal.name} del ${WEEKDAY_LABELS[day].lower}` : meal.name;
  const { range } = shape;
  const changes = perDay ? { "data-day": "" } : {};

  async function deleteMeal(form: FormData) {
    const forgotten = owner.saves.forget(`${owner.id}/${meal.id}`);
    const result = await track(owner.deleteMeal(form).then(() => ({ ok: true as const })));
    if (result.ok) return;
    forgotten.undo();
    notify.error("No se pudo borrar la comida. Probá de nuevo.");
  }

  return (
    <section id={`meal-${meal.id}`} data-part data-meal={meal.id} data-flip={`meal:${meal.id}`} aria-label={where} className="menu-meal scroll-mt-20">
      <header>
        <h3 className="sr-only">{where}</h3>
        <div data-flip={`name:${meal.id}`}>
          <MealName meal={meal} />
        </div>
        <div data-flip={`energy:${meal.id}`} data-flip-end="" className="relative">
          <div {...changes}>
            <Energy text={mealText(view, servingOn(view, day ?? "MON"))} kcal={shape.kcal} />
          </div>
        </div>
        {range || (day && !perDay) ? (
          <div data-tool className="menu-meal-about text-pretty text-subheadline tabular-nums text-muted-foreground">
            {range ? <p>{`De ${formatPlanKcal(range.min)} a ${formatPlanKcal(range.max)} kcal`}</p> : null}
            {day && !perDay ? <p>Igual todos los días</p> : null}
          </div>
        ) : null}
        <div data-tool className="menu-meal-more">
          <MealCardMenu
            kind={owner.kind}
            ownerId={owner.id}
            ownerField={owner.field}
            meal={meal}
            day={day}
            isFirst={isFirst}
            isLast={isLast}
            deleteMealAction={deleteMeal}
            onModeChanged={onModeChanged}
          />
        </div>
      </header>
      <div className="relative min-w-0">
        {/* Una comida que es igual todos los días no cambia al pasar de un día a otro. */}
        <div key={perDay ? day : "all"} {...changes}>
          <MealFoods
            meal={meal}
            view={view}
            shape={shape}
            day={day}
            weekday={perDay ? day : ""}
            where={where}
            onQuantity={onQuantity}
            onRemove={onRemove}
            onAddRecipe={onAddRecipe}
          />
        </div>
      </div>
    </section>
  );
}

/** Su nombre, que se cambia escribiendo encima. En blanco vuelve al que tenía. */
function MealName({ meal: { id, name } }: { meal: TemplateMeal }) {
  const owner = useMenuOwner();
  const field = useDraft(`${owner.id}/${id}/nombre`, { name }, {
    problems: (value) => (value.name === "" ? { name: "Poné un nombre." } : {}),
    send: (value) => renameMealAction({ kind: owner.kind, ownerId: owner.id, mealId: id, name: value.name }),
    lost: (value, _fields, saved) => `No se guardó «${value.name}» como nombre de «${saved.name}».`,
  });
  return <InlineText quiet label="Nombre de la comida" maxLength={60} {...field("name", { blank: false })} className="text-body font-semibold leading-6" />;
}

/** Lo que dice debajo del nombre (mealText), con las kcal que se ven cambiar. */
function Energy({ text, kcal }: { text: string | null; kcal: number | null }) {
  if (text === null) return null;
  const number = kcal === null ? null : formatPlanKcal(kcal);
  const at = number === null ? -1 : text.indexOf(number);
  if (number === null || at < 0) return <p className="text-pretty text-subheadline text-muted-foreground">{text}</p>;
  // «kcal» acompaña a la cifra; lo que sigue puede bajar de renglón.
  const [, unit, rest] = /^( kcal,?)(.*)$/.exec(text.slice(at + number.length)) ?? ["", "", ""];
  return (
    <p className="text-pretty text-subheadline tabular-nums text-muted-foreground">
      {text.slice(0, at)}
      <NumericText value={kcal!} text={number}><span className="whitespace-pre">{unit}</span></NumericText>
      {rest}
    </p>
  );
}

function MealFoods({ meal, view, shape, day, weekday, where, onQuantity, onRemove, onAddRecipe }: Pick<
  EditMealProps, "meal" | "view" | "shape" | "day" | "onQuantity" | "onRemove" | "onAddRecipe"
> & { weekday: Weekday | ""; where: string }) {
  const { kind } = useMenuOwner();
  const [openItem, setOpenItem] = useState<string | null>(null);
  const items = day ? itemsForDay(meal, day) : meal.items;
  const { foods } = servingOn(view, day ?? "MON");
  const { foodsRef, onLeave } = useFocusAfterRemove(items);
  const { kcal } = shape;
  return (
    <div ref={foodsRef}>
      <ul className="-mt-1.5 empty:hidden max-md:-mt-2.5">
        <AnimatePresence initial={false}>
          {items.map((item, i) => {
            const row = {
              item,
              food: foods[i]!,
              where,
              onQuantity: (quantity: number) => onQuantity(item, quantity),
              onRemove: () => {
                onLeave(item.id);
                onRemove(item.id);
              },
            };
            return kind === "plan" ? <FoodRow key={item.id} {...row} /> : (
              <EditFood
                key={item.id}
                {...row}
                share={meal.isOptions || !kcal || !item.macros ? null : item.macros.kcal / kcal}
                open={openItem === item.id}
                onToggle={() => setOpenItem((id) => (id === item.id ? null : item.id))}
              />
            );
          })}
        </AnimatePresence>
      </ul>
      {items.length === 0 ? <p className="leading-6 text-muted-foreground">Sin cargar</p> : null}
      <AddFood
        meal={meal}
        items={items}
        day={day}
        weekday={weekday}
        where={where}
        kcal={meal.isOptions ? null : items.length === 0 ? 0 : kcal}
        onAddRecipe={onAddRecipe}
      />
    </div>
  );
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
