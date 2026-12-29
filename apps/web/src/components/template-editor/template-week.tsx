"use client";

import { ChevronRight } from "lucide-react";
import { PLAN_SHAPE_TEXT, WEEKDAYS, WEEKDAY_LABELS, formatPlanKcal, type Weekday } from "@nutri-bot/core";
import { isDayLoaded, servingOn, type MenuMeal, type MenuView } from "@/app/(panel)/plantillas/menu-view";
import { cn } from "@/lib/utils";

const ROW = "press-none -mx-2.5 w-[calc(100%+1.25rem)] rounded-xl px-2.5 text-left hover:bg-overlay-hover pressed:bg-overlay-pressed max-md:min-h-11";

/**
 * La semana entera, para verla de un vistazo: primero lo que es igual todos los días y después cada día con lo suyo. Tocar una comida
 * lleva a ese día con esa comida a la vista.
 */
export function TemplateWeek({ menu, dayNote, onSelect }: {
  menu: MenuView;
  /** Lo que se dice de un día cargado, además de sus kcal: cómo viene contra el objetivo. */
  dayNote?: (day: Weekday) => string | null;
  onSelect: (day: Weekday, mealId: string | null) => void;
}) {
  const everyDay = menu.meals.filter((meal) => !meal.perDay);
  const perDay = menu.meals.filter((meal) => meal.perDay);
  return (
    <section aria-label="La semana entera">
      {everyDay.length > 0 ? (
        <section data-part data-tool className="menu-meal">
          <h3 className="text-body font-semibold leading-6">Todos los días</h3>
          <div className="-my-1.5">
            {everyDay.map((meal) => <MealLine key={meal.id} meal={meal} day="MON" where="todos los días" onSelect={onSelect} />)}
          </div>
        </section>
      ) : null}
      {WEEKDAYS.map((day, i) => {
        const { long, lower } = WEEKDAY_LABELS[day];
        const kcal = menu.days![i]!.kcal;
        const loaded = isDayLoaded(menu, day);
        const total = kcal !== null ? `${formatPlanKcal(kcal)} kcal` : loaded ? PLAN_SHAPE_TEXT.missing.QUANTITIES : "Sin cargar";
        const note = loaded ? (dayNote?.(day) ?? null) : null;
        return (
          <section key={day} data-part data-tool className="menu-meal">
            <h3 className="min-w-0">
              <button type="button" onClick={() => onSelect(day, null)} aria-label={`${long}, ${total}${note ? `, ${note}` : ""}. Ir a editar`} className={cn(ROW, "group -my-1.5 flex items-start justify-between gap-2 py-1.5")}>
                <span className="min-w-0">
                  <span className="block text-body font-semibold leading-6">{long}</span>
                  <span className="block text-subheadline tabular-nums text-muted-foreground">{total}</span>
                  {note ? <span className="block text-subheadline tabular-nums text-muted-foreground">{note}</span> : null}
                </span>
                <ChevronRight aria-hidden strokeWidth={1.75} className="mt-1 size-3.5 shrink-0 text-muted-foreground" />
              </button>
            </h3>
            {loaded ? (
              <div className="-my-1.5">
                {perDay.map((meal) => <MealLine key={meal.id} meal={meal} day={day} where={`del ${lower}`} onSelect={onSelect} />)}
              </div>
            ) : null}
          </section>
        );
      })}
    </section>
  );
}

function MealLine({ meal, day, where, onSelect }: { meal: MenuMeal; day: Weekday; where: string; onSelect: (day: Weekday, mealId: string) => void }) {
  const names = servingOn(meal, day).foods.map(({ name }) => name).join(", ");
  return (
    <button
      type="button"
      onClick={() => onSelect(day, meal.id)}
      aria-label={`${meal.name} ${where}: ${names || "sin cargar"}. Ir a editar`}
      className={cn(ROW, "grid grid-cols-[6.5rem_minmax(0,1fr)] items-baseline gap-x-3 py-1.5")}
    >
      <span className="text-subheadline text-muted-foreground [overflow-wrap:anywhere]">{meal.name}</span>
      <span className="line-clamp-2 min-w-0 leading-6 [overflow-wrap:anywhere]">
        {names ? `${meal.options ? "Elegí una: " : ""}${names}` : <span className="text-muted-foreground">Sin cargar</span>}
      </span>
    </button>
  );
}
