"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { ChevronLeft } from "lucide-react";
import { m } from "motion/react";
import { PLAN_IMPORT_TEXT, PLAN_SHAPE_TEXT, WEEKDAYS, WEEKDAY_LABELS, formatPlanKcal, type Weekday } from "@nutri-bot/core";
import { EdgeBlur, useEdgeBlur } from "@/components/edge-blur";
import { NumericText } from "@/components/numeric-text";
import { Button, ButtonLink, cn } from "@/components/ui";
import { DaySelector } from "@/components/weekly-menu/day-selector";
import { toDayParam } from "@/components/weekly-menu/day-param";
import { springs } from "@/lib/motion";
import { arrive } from "@/lib/soft-focus";
import { PARTIAL, dayText, isBlank, isDayLoaded, mealText, menuPending, menuUnit, servingOn, type MenuFood, type MenuMeal, type MenuView } from "./menu-view";
import { DaySwap, MenuSwap } from "./swap";

/** El menú elegido, escrito para leerse. La barra flota encima y muestra su nombre cuando el título ya pasó por debajo. */
export function MenuReader({ menu, index, still, onBack, readerRef, scrollerRef }: {
  menu: MenuView;
  /** Lugar en la lista. */
  index: number;
  /** El cambio de menú no se ve (teléfono, con la lista adelante). */
  still: boolean;
  onBack: () => void;
  readerRef: RefObject<HTMLElement | null>;
  scrollerRef: RefObject<HTMLDivElement | null>;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const chrome = useRef<HTMLDivElement>(null);
  const measure = useEdgeBlur(scrollerRef, chrome);
  // El día elegido es de este menú: el siguiente abre en el suyo.
  const [choice, setChoice] = useState<{ menu: string; day: Weekday } | null>(null);
  const day = choice?.menu === menu.id ? choice.day : menu.firstDay;

  function toTop() {
    if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    // El nombre de la barra ya es el nuevo: el anterior se va en su copia (MenuSwap) y este se apaga sin mostrarse.
    const name = chrome.current?.querySelector<HTMLElement>("[data-bar-title]");
    if (!name) return;
    name.style.transition = "none";
    measure();
    void name.offsetWidth;
    name.style.transition = "";
  }

  return (
    <article ref={readerRef} aria-labelledby="menu-title" className="menu-reader relative min-w-0 overflow-clip">
      <div
        ref={scrollerRef}
        tabIndex={0}
        role="region"
        aria-labelledby="menu-title"
        className={cn(
          "h-full overflow-y-auto overscroll-contain pt-[var(--bar)] outline-none [scroll-padding-top:var(--bar)]",
          "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring lg:rounded-r-[1.75rem]",
        )}
      >
        <MenuSwap
          id={menu.id}
          index={index}
          layer={layer}
          chrome={chrome}
          still={still}
          onSwap={toTop}
          className="menu-column px-4 pb-10 pt-2 md:px-6 md:pb-12 md:pt-4 min-[1200px]:px-10"
        >
          <MenuPage menu={menu} still={still} day={day} onDay={(next) => setChoice({ menu: menu.id, day: next })} />
        </MenuSwap>
      </div>
      <div ref={layer} className="pointer-events-none absolute inset-0 z-[1] overflow-clip" />
      <ReaderChrome ref={chrome} menu={menu} still={still} day={day} onBack={onBack} />
    </article>
  );
}

/** Lo que flota sobre el menú: volver (teléfono), su nombre y qué se puede hacer con él. */
function ReaderChrome({ ref, menu, still, day, onBack }: { ref: RefObject<HTMLDivElement | null>; menu: MenuView; still: boolean; day: Weekday; onBack: () => void }) {
  const { id, title, draft, shape } = menu;
  const blank = isBlank(menu);
  const href = `/plantillas/${id}${shape.weekly && !blank ? `?dia=${toDayParam(day)}` : ""}`;
  // Con un menú listo, editar es una más de sus acciones; con uno sin terminar, es lo que hay que hacer.
  const [action, variant] = blank ? (["Agregar comidas", "primary"] as const) : draft ? (["Revisar borrador", "primary"] as const) : (["Editar", "secondary"] as const);
  const actionRef = useRef<HTMLAnchorElement>(null);
  const said = useRef(action);
  useLayoutEffect(() => {
    if (said.current === action) return;
    said.current = action;
    if (actionRef.current && !still) arrive(actionRef.current, { x: 0, y: 0, blur: 4 });
  }, [action, still]);
  return (
    <div ref={ref} className="pointer-events-none absolute left-0 right-[var(--scrollbar,0px)] top-0 z-[2] flex h-[var(--bar)] items-center gap-2 px-2 md:px-4 min-[1200px]:px-6">
      <EdgeBlur />
      <Button variant="ghost" size="icon" onClick={onBack} aria-label="Volver a la lista" className="pointer-events-auto size-11 shrink-0 rounded-full md:hidden [&_svg]:size-[1.375rem]">
        <ChevronLeft strokeWidth={1.75} aria-hidden />
      </Button>
      {/* Repite el título, que ya se leyó: es para la vista. */}
      <p aria-hidden data-bar-title className="menu-bar-title mr-auto min-w-0 truncate text-headline">{title}</p>
      {/* Las acciones van a la derecha y el nombre les cede el ancho. */}
      <ButtonLink ref={actionRef} href={href} variant={variant} className="pointer-events-auto h-11 shrink-0 rounded-full px-4 lg:h-9">
        {action}
      </ButtonLink>
    </div>
  );
}

function MenuPage({ menu, still, day, onDay }: { menu: MenuView; still: boolean; day: Weekday; onDay: (day: Weekday) => void }) {
  const { shape, title, draft, notes, meals, texts } = menu;
  const pending = menuPending(menu);
  const byDay = menu.days !== null && !isBlank(menu);
  return (
    <>
      <h2 data-part data-big-title id="menu-title" className="w-fit text-balance text-title-1 font-semibold [overflow-wrap:anywhere] md:text-large-title md:font-semibold">
        {title}
      </h2>
      {shape.kcal === null ? (
        <p data-part className="mt-2 flex min-h-[2.125rem] items-center text-body text-muted-foreground">{PLAN_SHAPE_TEXT.missing[shape.missing ?? "QUANTITIES"]}</p>
      ) : (
        <p data-part data-keep className="mt-2 text-body text-muted-foreground">
          <NumericText key={still ? menu.id : "kcal"} value={shape.kcal} text={formatPlanKcal(shape.kcal)} className="text-title-1 font-medium text-foreground">
            <span className="whitespace-pre"> {menuUnit(menu)}</span>
          </NumericText>
        </p>
      )}
      {pending ? (
        <p data-part className="mt-2 max-w-[34rem] text-pretty text-body text-muted-foreground-vibrant">
          {draft ? <span className="font-medium text-warning">{PLAN_IMPORT_TEXT.draftChip}. </span> : null}
          {pending}
        </p>
      ) : null}
      {notes ? (
        <p data-part className="mt-2 max-w-[34rem] whitespace-pre-line text-pretty text-body text-muted-foreground-vibrant [overflow-wrap:anywhere]">{notes}</p>
      ) : null}
      {byDay ? <WeekDays menu={menu} day={day} onDay={onDay} /> : null}
      <DaySwap menu={menu.id} day={day} className={cn("menu-meals", byDay ? "mt-5" : "mt-8")}>
        {meals.map((meal) => (
          <Meal key={meal.id} meal={meal} day={day} />
        ))}
        {texts.length > 0 ? (
          <section data-part aria-label="Textos" className="border-t border-border pt-5">
            {texts.map(({ id, title: heading, body }) => (
              <div key={id} className="mb-5 max-w-[38rem] [overflow-wrap:anywhere]">
                <h3 className="text-body font-semibold leading-6">{heading}</h3>
                <p className="whitespace-pre-line text-body leading-6 text-muted-foreground-vibrant">{body}</p>
              </div>
            ))}
          </section>
        ) : null}
      </DaySwap>
    </>
  );
}

/** El selector de día de la app, con un solo fondo que viaja al elegido. */
function WeekDays({ menu, day, onDay }: { menu: MenuView; day: Weekday; onDay: (day: Weekday) => void }) {
  const at = WEEKDAYS.indexOf(day);
  const { kcal, partial } = menu.days![at]!;
  return (
    <div data-part className="mt-7 flex flex-col gap-3 min-[1200px]:flex-row min-[1200px]:items-center min-[1200px]:justify-between min-[1200px]:gap-4">
      <div className="relative isolate min-[1200px]:w-[25.5rem] min-[1200px]:shrink-0">
        <m.span
          aria-hidden
          initial={false}
          animate={{ x: `${at * 100}%` }}
          transition={springs.indicator}
          className="absolute inset-y-0 left-0 -z-10 w-[14.2857%] rounded-lg bg-primary-soft forced-colors:border"
        />
        <DaySelector
          value={day}
          onValueChange={(next) => {
            if (next !== "WEEK") onDay(next);
          }}
          includeWeek={false}
          loadedDays={WEEKDAYS.filter((weekday) => isDayLoaded(menu, weekday))}
          className="gap-0 sm:grid sm:w-full sm:gap-0 [&>button]:min-w-0 [&>button]:px-0 [&>[data-state=on]]:bg-transparent"
        />
      </div>
      <p role="status" className="min-w-0 text-body tabular-nums text-muted-foreground min-[1200px]:text-right">
        {kcal === null ? (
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

function Meal({ meal, day }: { meal: MenuMeal; day: Weekday }) {
  const serving = servingOn(meal, day);
  const changes = meal.perDay ? { "data-day": "" } : {};
  return (
    <section data-part className="menu-meal">
      <header>
        <h3 className="text-body font-semibold leading-6 [overflow-wrap:anywhere]">{meal.name}</h3>
        <div className="relative">
          <p {...changes} className="text-pretty text-subheadline tabular-nums text-muted-foreground empty:hidden">{mealText(meal, serving)}</p>
        </div>
      </header>
      <div className="relative min-w-0">
        <div {...changes}>
          {serving.foods.length > 0 ? (
            <ul className="space-y-1.5">
              {serving.foods.map((food) => (
                <Food key={food.id} {...food} />
              ))}
            </ul>
          ) : (
            <p className="leading-6 text-muted-foreground">Sin cargar</p>
          )}
        </div>
      </div>
    </section>
  );
}

function Food({ name, note, amount, grams }: MenuFood) {
  return (
    <li className="flex items-baseline justify-between gap-4 leading-6 md:gap-6">
      {/* Una nota que no entra al lado baja entera, pegada a su alimento: no se confunde con el que sigue. */}
      <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 [overflow-wrap:anywhere]">
        <span className="min-w-0">{name}</span>
        {note ? <span className="min-w-0 text-pretty text-subheadline text-muted-foreground">{note}</span> : null}
      </span>
      {amount || grams ? (
        <span className="shrink-0 whitespace-nowrap text-right tabular-nums">
          {amount}
          {grams ? <span className="inline-block min-w-[3.25rem] pl-1 text-subheadline leading-6 text-muted-foreground">{grams}</span> : null}
        </span>
      ) : null}
    </li>
  );
}
