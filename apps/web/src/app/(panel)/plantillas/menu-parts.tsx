"use client";

import { m } from "motion/react";
import { PLAN_SHAPE_TEXT, WEEKDAYS, WEEKDAY_LABELS, formatPlanKcal, type Weekday } from "@nutri-bot/core";
import { NumericText } from "@/components/numeric-text";
import { DaySelector } from "@/components/weekly-menu/day-selector";
import { springs } from "@/lib/motion";
import { PARTIAL, dayText, isDayLoaded, menuUnit, type MenuFood, type MenuView } from "./menu-view";

// Lo que se ve igual leyendo un menú y editándolo. `data-flip` nombra lo que sigue siendo lo mismo entre los dos (mode-swap.tsx).

/** Las kcal del menú, o por qué no se saben. */
export function MenuKcal({ menu }: { menu: MenuView }) {
  const { shape } = menu;
  if (shape.kcal === null) {
    return <p data-part data-flip="kcal" className="mt-2 flex min-h-[2.125rem] items-center text-body text-muted-foreground">{PLAN_SHAPE_TEXT.missing[shape.missing ?? "QUANTITIES"]}</p>;
  }
  return (
    <p data-part data-flip="kcal" className="mt-2 text-body text-muted-foreground">
      <NumericText key={menu.id} value={shape.kcal} text={formatPlanKcal(shape.kcal)} className="text-title-1 font-medium text-foreground">
        <span className="whitespace-pre"> {menuUnit(menu)}</span>
      </NumericText>
    </p>
  );
}

/** El selector de día de la app, con un solo fondo que viaja al elegido. `day` null: la semana entera. */
export function WeekDays({ menu, day, onDay }: { menu: MenuView; day: Weekday | null; onDay: (day: Weekday) => void }) {
  const at = day === null ? 0 : WEEKDAYS.indexOf(day);
  const { kcal, partial } = day === null ? { kcal: null, partial: false } : menu.days![at]!;
  return (
    <div data-part data-flip="days" className="mt-7 flex flex-col gap-3 min-[1200px]:flex-row min-[1200px]:items-center min-[1200px]:justify-between min-[1200px]:gap-4">
      <div className="relative isolate min-[1200px]:w-[25.5rem] min-[1200px]:shrink-0">
        <m.span
          aria-hidden
          initial={false}
          animate={{ x: `${at * 100}%`, opacity: day === null ? 0 : 1 }}
          transition={springs.indicator}
          className="absolute inset-y-0 left-0 -z-10 w-[14.2857%] rounded-lg bg-primary-soft forced-colors:border"
        />
        <DaySelector
          value={day ?? "WEEK"}
          onValueChange={(next) => {
            if (next !== "WEEK") onDay(next);
          }}
          includeWeek={false}
          loadedDays={WEEKDAYS.filter((weekday) => isDayLoaded(menu, weekday))}
          className="gap-0 sm:grid sm:w-full sm:gap-0 [&>button]:min-w-0 [&>button]:px-0 [&>[data-state=on]]:bg-transparent"
        />
      </div>
      <p role="status" className="min-w-0 text-body tabular-nums text-muted-foreground min-[1200px]:text-right">
        {day === null ? "La semana entera" : kcal === null ? (
          dayText(menu, day)
        ) : (
          <>
            {WEEKDAY_LABELS[day].long}, <NumericText key={menu.id} value={kcal} text={formatPlanKcal(kcal)}><span className="whitespace-pre"> kcal{partial ? "," : ""}</span></NumericText>
            {partial ? <> <span className="whitespace-nowrap">{PARTIAL}</span></> : null}
          </>
        )}
      </p>
    </div>
  );
}

/** Un alimento en una línea: qué es, y a la derecha cuánto. */
export function FoodLine({ food: { id, name, note, amount, grams } }: { food: MenuFood }) {
  return (
    <>
      {/* Una nota que no entra al lado baja entera, pegada a su alimento: no se confunde con el que sigue. */}
      <span data-flip={`food:${id}`} className="flex min-w-0 flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
        <span className="min-w-0">{name}</span>
        {note ? <span className="min-w-0 text-pretty text-subheadline text-muted-foreground">{note}</span> : null}
      </span>
      {amount || grams ? (
        <span data-flip={`amount:${id}`} data-flip-end="" className="shrink-0 whitespace-nowrap text-right tabular-nums">
          {amount}
          {grams ? <span className="inline-block min-w-[3.25rem] pl-1 text-subheadline leading-6 text-muted-foreground">{grams}</span> : null}
        </span>
      ) : null}
    </>
  );
}
