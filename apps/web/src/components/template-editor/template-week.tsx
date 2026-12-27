"use client";

import type { RefObject } from "react";
import { PLAN_SHAPE_TEXT, WEEKDAYS, WEEKDAY_LABELS, formatPlanKcal, itemsForDay, type PlanShape, type Weekday } from "@nutri-bot/core";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { itemLabel } from "@/components/weekly-menu/labels";
import { cn } from "@/lib/utils";

const ROW =
  "press-none -mx-3 min-h-9 w-[calc(100%+1.5rem)] rounded-xl px-3 py-1.5 text-left hover:bg-overlay-hover pressed:bg-overlay-pressed max-lg:min-h-11";

/**
 * La semana entera, para leerla de un vistazo: primero lo que es igual todos los días y después cada día con lo suyo. Tocar una
 * comida lleva a ese día con esa comida a la vista.
 */
export function TemplateWeek({
  meals,
  shape,
  ref,
  onSelect,
}: {
  meals: MealView[];
  shape: PlanShape;
  /** Recibe el foco al llegar desde «Ver la semana». */
  ref: RefObject<HTMLElement | null>;
  onSelect: (day: Weekday, mealId: string | null) => void;
}) {
  const everyDay = meals.filter((meal) => meal.mode === "EVERY_DAY");
  const perDay = meals.filter((meal) => meal.mode === "PER_DAY");
  return (
    <section ref={ref} tabIndex={-1} aria-label="La semana entera" className="divide-y outline-none [&>section:first-child]:pt-0">
      {everyDay.length > 0 ? (
        <section className="py-3">
          <h2 className="text-title-3 font-medium">Todos los días</h2>
          {everyDay.map((meal) => (
            <MealLine key={meal.id} meal={meal} items={meal.items} where="todos los días" onClick={() => onSelect("MON", meal.id)} />
          ))}
        </section>
      ) : null}
      {WEEKDAYS.map((day, i) => {
        const { kcal, meals: loaded } = shape.days[i]!;
        const { long, lower } = WEEKDAY_LABELS[day];
        const total = kcal !== null ? `${formatPlanKcal(kcal)} kcal` : loaded.length > 0 ? PLAN_SHAPE_TEXT.missing.QUANTITIES : "Sin cargar";
        return (
          <section key={day} className="py-3">
            <h2>
              <button type="button" onClick={() => onSelect(day, null)} aria-label={`${long}, ${total}. Ir a editar`} className={cn(ROW, "flex items-baseline justify-between gap-3")}>
                <span className="text-title-3 font-medium">{long}</span>
                {kcal === null ? (
                  <span className="text-callout text-muted-foreground">{total}</span>
                ) : (
                  <span className="text-title-3 font-medium tabular-nums">
                    {formatPlanKcal(kcal)}
                    <span className="text-subheadline font-normal text-muted-foreground"> kcal</span>
                  </span>
                )}
              </button>
            </h2>
            {(loaded.length > 0 ? perDay : []).map((meal) => (
              <MealLine key={meal.id} meal={meal} items={itemsForDay(meal, day)} where={`del ${lower}`} onClick={() => onSelect(day, meal.id)} />
            ))}
          </section>
        );
      })}
    </section>
  );
}

function MealLine({ meal, items, where, onClick }: { meal: MealView; items: MealItemView[]; where: string; onClick: () => void }) {
  const names = items.map(itemLabel).join(" · ");
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${meal.name} ${where}: ${names || "vacío"}. Ir a editar`}
      className={cn(ROW, "grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-x-3")}
    >
      <span className="text-callout text-muted-foreground [overflow-wrap:anywhere]">{meal.name}</span>
      <span className="line-clamp-2 min-w-0 break-words">
        {names ? `${meal.isOptions ? "Elegí una: " : ""}${names}` : <span className="text-muted-foreground">Vacío</span>}
      </span>
    </button>
  );
}
