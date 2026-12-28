"use client";

import { memo, useMemo, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import type { RecipeShelf } from "@nutri-bot/core";
import { RowGlide } from "@/components/row-glide";
import { whole } from "../alimentos/food-item";
import { GROUP, ListSwap } from "../alimentos/list-swap";
import type { RecipeReadingView } from "./recipe-reader";

export const rowId = (id: string) => `receta-${id}`;

/** Las primeras filas toman foco una detrás de otra al entrar (templates.css, `.menu-row`); el resto no se ve. */
const INTRO = 24;

/** Las recetas por momento del día. Es una sola parada del teclado (`listbox`): las flechas eligen. */
export function RecipeList({ shelves, titled, current, onPick, onKeyDown, listRef, scroller, layer }: {
  shelves: readonly RecipeShelf<RecipeReadingView>[];
  /** Con el nombre de cada momento. Si se eligió uno, ya se sabe. */
  titled: boolean;
  current: string;
  onPick: (id: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  listRef: RefObject<HTMLDivElement | null>;
  scroller: RefObject<HTMLElement | null>;
  layer: RefObject<HTMLElement | null>;
}) {
  const rows = useMemo(() => shelves.flatMap((s) => [...(titled ? [GROUP + s.key] : []), ...s.recipes.map(({ id }) => id)]), [shelves, titled]);
  const isShown = rows.includes(current);
  let place = 0;
  return (
    <div
      ref={listRef}
      role="listbox"
      data-foods
      aria-label="Recetas"
      aria-activedescendant={isShown ? rowId(current) : undefined}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="food-list relative isolate px-1 pb-8 pt-1 outline-none md:px-3"
    >
      <RowGlide row={isShown ? rowId(current) : null} order={rows} />
      <ListSwap rows={rows} scroller={scroller} layer={layer}>
        {shelves.map(({ key, title, recipes }) => (
          <div key={key} role="group" aria-label={title}>
            {titled ? (
              <p aria-hidden data-row={GROUP + key} className="food-group">
                <span>{title}</span> <span>{whole.format(recipes.length)}</span>
              </p>
            ) : null}
            {recipes.map((recipe) => (
              <Row key={recipe.id} recipe={recipe} selected={recipe.id === current} place={place++} onPick={onPick} />
            ))}
          </div>
        ))}
      </ListSwap>
    </div>
  );
}

const Row = memo(function Row({ recipe, selected, place, onPick }: { recipe: RecipeReadingView; selected: boolean; place: number; onPick: (id: string) => void }) {
  return (
    <div
      id={rowId(recipe.id)}
      role="option"
      aria-selected={selected}
      data-row={recipe.id}
      onClick={() => onPick(recipe.id)}
      style={place < INTRO ? ({ "--i": place } as CSSProperties) : undefined}
      className={place < INTRO ? "food-row menu-row" : "food-row"}
    >
      <span>
        <b>{recipe.name}</b>
        {recipe.perPortion ? null : <small> Falta cuánto rinde</small>}
      </span>{" "}
      <span>{recipe.perPortion ? whole.format(recipe.perPortion.kcal) : null}</span>
    </div>
  );
});
