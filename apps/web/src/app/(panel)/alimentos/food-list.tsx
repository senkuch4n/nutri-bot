"use client";

import { memo, useMemo, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import type { FoodSection, FoodSortKey } from "@nutri-bot/core";
import { RowGlide } from "@/components/row-glide";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { kcalText, nameParts, upTo1, whole, type FoodItem } from "./food-item";
import { GROUP, ListSwap } from "./list-swap";

export const rowId = (id: string) => `alimento-${id}`;

/** Las primeras filas toman foco una detrás de otra al entrar (templates.css, `.menu-row`); el resto no se ve. */
const INTRO = 24;

function valueOf(food: FoodItem, sort: FoodSortKey): string {
  if (sort === "name" || sort === "kcalPer100") return kcalText(food.kcalPer100);
  const value = food[sort];
  return value === null ? "–" : upTo1.format(value);
}

/**
 * Los alimentos: por grupo, o corridos si se ordenan por un valor. Es una sola parada del teclado (`listbox`): las flechas eligen.
 */
export function FoodList({ foods, sections, sort, current, isActive, onPick, onKeyDown, listRef, scroller, layer }: {
  foods: readonly FoodItem[];
  /** null: sin dividir por grupo. */
  sections: readonly FoodSection<FoodItem>[] | null;
  sort: FoodSortKey;
  current: string;
  isActive: (food: FoodItem) => boolean;
  onPick: (id: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  listRef: RefObject<HTMLDivElement | null>;
  scroller: RefObject<HTMLElement | null>;
  layer: RefObject<HTMLElement | null>;
}) {
  const isShown = foods.some(({ id }) => id === current);
  const rows = useMemo(
    () => (sections ? sections.flatMap((s) => [GROUP + s.group, ...s.foods.map(({ id }) => id)]) : foods.map(({ id }) => id)),
    [foods, sections],
  );
  let place = 0;
  const row = (food: FoodItem) => (
    <Row
      key={food.id}
      food={food}
      value={valueOf(food, sort)}
      showGroup={sections === null}
      active={isActive(food)}
      selected={food.id === current}
      place={place++}
      onPick={onPick}
    />
  );
  return (
    <div
      ref={listRef}
      role="listbox"
      data-foods
      aria-label="Alimentos"
      aria-activedescendant={isShown ? rowId(current) : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="food-list relative isolate px-1 pb-8 pt-1 outline-none md:px-3"
    >
      <RowGlide row={isShown ? rowId(current) : null} order={rows} />
      <ListSwap rows={rows} scroller={scroller} layer={layer}>
        {sections
          ? sections.map(({ group, foods: mine }) => (
              <div key={group} role="group" aria-labelledby={`grupo-${group}`}>
                <p id={`grupo-${group}`} data-row={GROUP + group} className="food-group">
                  <span>{foodGroupShortLabel(group)}</span> <span>{whole.format(mine.length)}</span>
                </p>
                {mine.map(row)}
              </div>
            ))
          : foods.map(row)}
      </ListSwap>
    </div>
  );
}

const Row = memo(function Row({ food, value, showGroup, active, selected, place, onPick }: {
  food: FoodItem;
  value: string;
  showGroup: boolean;
  active: boolean;
  selected: boolean;
  place: number;
  onPick: (id: string) => void;
}) {
  const { head, rest } = nameParts(food.name);
  const note = [showGroup ? foodGroupShortLabel(food.group) : null, active ? null : "Fuera de tus planes"].filter(Boolean).join(" · ");
  return (
    <div
      id={rowId(food.id)}
      role="option"
      aria-selected={selected}
      data-row={food.id}
      data-off={active ? undefined : ""}
      onClick={() => onPick(food.id)}
      style={place < INTRO ? ({ "--i": place } as CSSProperties) : undefined}
      className={place < INTRO ? "food-row menu-row" : "food-row"}
    >
      <span>
        <b>{head}</b>
        {rest}
        {note ? <small> {note}</small> : null}
      </span>{" "}
      <span>{value}</span>
    </div>
  );
});
