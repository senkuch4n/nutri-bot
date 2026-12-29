"use client";

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useLinkStatus } from "next/link";
import { ChevronLeft, LoaderCircle } from "lucide-react";
import { PLAN_IMPORT_TEXT, type Weekday } from "@nutri-bot/core";
import { Button, ButtonLink, cn } from "@/components/ui";
import { arrive } from "@/lib/soft-focus";
import { editorHref } from "./library";
import { MENU_COLUMN, MenuPane, type MenuPaneHandle } from "./menu-pane";
import { FoodLine, MenuKcal, WeekDays } from "./menu-parts";
import { isBlank, mealText, menuPending, servingOn, type MenuMeal, type MenuView } from "./menu-view";
import { DaySwap, MenuSwap } from "./swap";

/** El menú elegido, escrito para leerse. */
export function MenuReader({ ref, menu, index, still, day, onDay, onBack, layer }: {
  ref: RefObject<MenuPaneHandle | null>;
  menu: MenuView;
  /** Lugar en la lista. */
  index: number;
  /** El cambio de menú no se ve (teléfono, con la lista adelante). */
  still: boolean;
  day: Weekday;
  onDay: (day: Weekday) => void;
  onBack: () => void;
  /** Donde queda el menú anterior mientras se va. */
  layer: RefObject<HTMLDivElement | null>;
}) {
  function toTop() {
    const pane = ref.current;
    if (pane?.scroller) pane.scroller.scrollTop = 0;
    // El nombre de la barra ya es el nuevo: el anterior se va en su copia (MenuSwap) y este se apaga sin mostrarse.
    const name = pane?.bar?.querySelector<HTMLElement>("[data-bar-title]");
    if (!pane || !name) return;
    name.style.transition = "none";
    pane.measure();
    void name.offsetWidth;
    name.style.transition = "";
  }

  return (
    <MenuPane
      ref={ref}
      title={menu.title}
      before={
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Volver a la lista" className="size-11 shrink-0 rounded-full md:hidden [&_svg]:size-[1.375rem]">
          <ChevronLeft strokeWidth={1.75} aria-hidden />
        </Button>
      }
      actions={<EditLink menu={menu} still={still} day={day} />}
    >
      <MenuSwap id={menu.id} index={index} layer={layer} pane={ref} still={still} onSwap={toTop} className={MENU_COLUMN}>
        <MenuPage menu={menu} day={day} onDay={onDay} />
      </MenuSwap>
    </MenuPane>
  );
}

/** Editar. Se trae recién cuando se lo apunta o se lo enfoca: al tocarlo, el menú ya está listo para cambiar. */
function EditLink({ menu, still, day }: { menu: MenuView; still: boolean; day: Weekday }) {
  const { id, draft, shape } = menu;
  const [wanted, setWanted] = useState<string | null>(null);
  const blank = isBlank(menu);
  const href = editorHref(id, shape.weekly && !blank ? day : null);
  // Con un menú listo, editar es una más de sus acciones; con uno sin terminar, es lo que hay que hacer.
  const [action, variant] = blank ? (["Agregar comidas", "primary"] as const) : draft ? (["Revisar borrador", "primary"] as const) : (["Editar", "secondary"] as const);
  const ref = useRef<HTMLAnchorElement>(null);
  const said = useRef(action);
  useLayoutEffect(() => {
    if (said.current === action) return;
    said.current = action;
    if (ref.current && !still) arrive(ref.current, { x: 0, y: 0, blur: 4 });
  }, [action, still]);
  const want = () => setWanted(href);
  return (
    <ButtonLink
      ref={ref}
      href={href}
      variant={variant}
      prefetch={wanted === href}
      // El lugar y el foco los lleva ModeSwap.
      scroll={false}
      onPointerEnter={want}
      onPointerDown={want}
      onFocus={want}
      data-mode-action
      className={cn("h-11 shrink-0 rounded-full px-4 has-[svg]:text-transparent lg:h-9", variant === "primary" && "[&_svg]:text-primary-foreground")}
    >
      {action}
      <Opening />
    </ButtonLink>
  );
}

/** Si traer el menú tarda, lo dice en el mismo botón, sin cambiarle el ancho (`has-[svg]` le saca el texto). */
function Opening() {
  const { pending } = useLinkStatus();
  return pending ? <LoaderCircle aria-hidden className="absolute text-foreground [animation:spin_1s_linear_infinite,fade-in_150ms_both]" /> : null;
}

function MenuPage({ menu, day, onDay }: { menu: MenuView; day: Weekday; onDay: (day: Weekday) => void }) {
  const { title, draft, notes, meals, texts } = menu;
  const pending = menuPending(menu);
  const byDay = menu.days !== null && !isBlank(menu);
  return (
    <>
      <h2 data-part data-flip="title" data-big-title id="menu-title" className="w-fit text-title-1 font-semibold [overflow-wrap:anywhere] md:text-large-title md:font-semibold">
        {title}
      </h2>
      <MenuKcal menu={menu} />
      {pending ? (
        <p data-part className="mt-2 max-w-[34rem] text-pretty text-body text-muted-foreground-vibrant">
          {draft ? <span className="font-medium text-warning">{PLAN_IMPORT_TEXT.draftChip}. </span> : null}
          {pending}
        </p>
      ) : null}
      {notes ? (
        <p data-part data-flip="notes" className="menu-writable mt-2 max-w-[34rem] whitespace-pre-line text-body text-muted-foreground-vibrant [overflow-wrap:anywhere]">{notes}</p>
      ) : null}
      {byDay ? <WeekDays menu={menu} day={day} onDay={onDay} /> : null}
      <DaySwap menu={menu.id} day={day} className={cn("menu-meals", byDay ? "mt-5" : "mt-8")}>
        {meals.map((meal) => (
          <Meal key={meal.id} meal={meal} day={day} />
        ))}
        {texts.length > 0 ? (
          <section data-part data-flip="texts" aria-label="Textos" className="border-t border-border pt-5">
            {texts.map(({ id, title: heading, body }) => (
              <div key={id} className="mb-5 max-w-[38rem] [overflow-wrap:anywhere]">
                <h3 data-flip={`heading:${id}`} className="text-body font-semibold leading-6">{heading}</h3>
                <p data-flip={`body:${id}`} className="whitespace-pre-line text-body leading-6 text-muted-foreground-vibrant">{body}</p>
              </div>
            ))}
          </section>
        ) : null}
      </DaySwap>
    </>
  );
}

function Meal({ meal, day }: { meal: MenuMeal; day: Weekday }) {
  const serving = servingOn(meal, day);
  const changes = meal.perDay ? { "data-day": "" } : {};
  return (
    <section data-part data-flip={`meal:${meal.id}`} className="menu-meal">
      <header>
        <h3 data-flip={`name:${meal.id}`} className="menu-writable text-body font-semibold leading-6 [overflow-wrap:anywhere]">{meal.name}</h3>
        <div data-flip={`energy:${meal.id}`} data-flip-end="" className="relative">
          <p {...changes} className="text-pretty text-subheadline tabular-nums text-muted-foreground empty:hidden">{mealText(meal, serving)}</p>
        </div>
      </header>
      <div className="relative min-w-0">
        <div {...changes}>
          {serving.foods.length > 0 ? (
            <ul className="space-y-1.5">
              {serving.foods.map((food) => (
                <li key={food.id} className="flex items-baseline justify-between gap-4 leading-6 md:gap-6">
                  <FoodLine food={food} />
                </li>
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
