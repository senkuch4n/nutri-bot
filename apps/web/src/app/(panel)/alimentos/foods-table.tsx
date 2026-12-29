"use client";

import { Fragment, type RefObject } from "react";
import { ArrowDown } from "lucide-react";
import type { FoodSection, FoodSortKey } from "@nutri-bot/core";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { FoodDetail } from "./food-detail";
import { FoodListRow, whole, type FoodItem } from "./food-row";

/** Al buscar en todos los grupos, cada uno muestra primero estos. */
export const PEEK = 8;

const COLUMNS: readonly { key: FoodSortKey; full: string; unit?: string; short: string }[] = [
  { key: "name", full: "Alimento, valores cada 100 g", short: "Cada 100 g" },
  { key: "kcalPer100", full: "kcal", short: "kcal" },
  { key: "proteinPer100", full: "Proteínas", unit: " (g)", short: "Prot." },
  { key: "carbsPer100", full: "Carbohidratos", unit: " (g)", short: "Carb." },
  { key: "fatPer100", full: "Grasas", unit: " (g)", short: "Grasas" },
];

/** Un alimento abierto, o que se está cerrando. */
export interface Panel {
  id: string;
  open: boolean;
  still: boolean;
}

/** Los alimentos, en columnas. Se ordena desde los títulos, que quedan a la vista; un alimento se abre debajo de su fila. */
export function FoodsTable({
  foods,
  sections,
  sort,
  matching,
  panels,
  isActive,
  showGroup,
  expanded,
  lastPortion,
  head,
  onSort,
  onExpand,
  onOpen,
  onToggle,
  onGrow,
  onGone,
}: {
  foods: readonly FoodItem[];
  /** Divididos por grupo; null si van todos seguidos. */
  sections: readonly FoodSection<FoodItem>[] | null;
  sort: FoodSortKey;
  /** Se está buscando: sin otro orden, van por coincidencia y no por nombre. */
  matching: boolean;
  panels: readonly Panel[];
  isActive: (food: FoodItem) => boolean;
  /** El título de la pantalla no dice de qué grupo son. */
  showGroup: boolean;
  /** Los grupos que ya se pidieron enteros. */
  expanded: ReadonlySet<string>;
  lastPortion: RefObject<string>;
  /** Los títulos de las columnas. */
  head: RefObject<HTMLTableSectionElement | null>;
  onSort: (sort: FoodSortKey) => void;
  onExpand: (group: string, section: HTMLElement | null) => void;
  onOpen: (food: FoodItem, row: HTMLElement) => void;
  onToggle: (food: FoodItem, active: boolean) => void;
  onGrow: (id: string, progress: number, height: number) => void;
  onGone: (id: string) => void;
}) {
  const rows = (some: readonly FoodItem[]) =>
    some.map((food) => {
      const panel = panels.find((p) => p.id === food.id);
      return (
        <Fragment key={food.id}>
          <FoodListRow
            food={food}
            showGroup={showGroup && !sections}
            active={isActive(food)}
            open={panel?.open ?? false}
            mounted={panel !== undefined}
            onOpen={onOpen}
          />
          {panel ? (
            <tr className="foods-open">
              <td colSpan={COLUMNS.length}>
                <FoodDetail
                  food={food}
                  open={panel.open}
                  still={panel.still}
                  active={isActive(food)}
                  showGroup={showGroup}
                  lastPortion={lastPortion}
                  onToggle={onToggle}
                  onGrow={onGrow}
                  onGone={onGone}
                />
              </td>
            </tr>
          ) : null}
        </Fragment>
      );
    });

  return (
    <table className="foods-table">
      <thead ref={head}>
        <tr>
          {COLUMNS.map(({ key, full, unit, short }) => {
            const on = sort === key;
            const sorted = key === "name" ? (on && !matching ? "ascending" : "none") : on ? "descending" : "none";
            return (
              <th key={key} scope="col" aria-sort={sorted} data-on={on && key !== "name" ? "" : undefined}>
                {/* Tocar otra vez la que ordena vuelve al orden de siempre. */}
                <button type="button" title={key === "name" ? undefined : "Ordenar de mayor a menor"} onClick={() => onSort(on ? "name" : key)}>
                  {on && key !== "name" ? <ArrowDown aria-hidden strokeWidth={2} /> : null}
                  <span className="foods-full">
                    {full}
                    {unit ? <small>{unit}</small> : null}
                  </span>
                  <span className="foods-short">{short}</span>
                </button>
              </th>
            );
          })}
        </tr>
      </thead>
      {sections ? (
        sections.map(({ group, foods: mine }) => {
          const cut = mine.length > PEEK && !expanded.has(group);
          return (
            <tbody key={group}>
              <tr>
                <th colSpan={COLUMNS.length} scope="rowgroup">
                  <h2>
                    {foodGroupShortLabel(group)} <small>{whole.format(mine.length)}</small>
                    {cut ? (
                      <button type="button" onClick={(e) => onExpand(group, e.currentTarget.closest("tbody"))}>
                        Ver los {whole.format(mine.length)}
                      </button>
                    ) : null}
                  </h2>
                </th>
              </tr>
              {rows(cut ? mine.slice(0, PEEK) : mine)}
            </tbody>
          );
        })
      ) : (
        <tbody>{rows(foods)}</tbody>
      )}
    </table>
  );
}
