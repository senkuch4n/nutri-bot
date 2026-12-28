"use client";

import { memo } from "react";
import type { EnergyProfile } from "@nutri-bot/core";
import { foodGroupShortLabel } from "@/lib/food-groups";
import type { FoodFactsData } from "./food-facts";

export interface FoodRow extends FoodFactsData {
  name: string;
  group: string;
  source: "SARA2" | "PROPIO";
  active: boolean;
}
/** Lo que se calcula una sola vez por alimento. */
export interface FoodItem extends FoodRow {
  searchText: string;
  profile: EnergyProfile | null;
}

export const whole = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
export const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
/** En una columna, todos con un decimal: las comas quedan alineadas. */
const one = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Con menos de 10, un decimal dice más que un 0 redondeado. */
export const kcalText = (kcal: number) => (kcal > 0 && kcal < 9.95 ? upTo1 : whole).format(kcal);
export const foodDetailId = (id: string) => `alimento-${id}`;

/** Un alimento de la tabla: su nombre y, cada 100 g, la energía y los macros. */
export const FoodListRow = memo(function FoodListRow({
  food,
  showGroup,
  active,
  open,
  mounted,
  onOpen,
}: {
  food: FoodItem;
  /** La lista no está dividida por grupo. */
  showGroup: boolean;
  active: boolean;
  open: boolean;
  /** Su detalle está en la página. */
  mounted: boolean;
  onOpen: (food: FoodItem, row: HTMLElement) => void;
}) {
  const note = [showGroup ? foodGroupShortLabel(food.group) : null, active ? null : "Fuera de tus planes"].filter(Boolean).join(" · ");
  return (
    <tr data-cell data-off={active ? undefined : ""} className="foods-row" onClick={(e) => onOpen(food, e.currentTarget)}>
      <th scope="row">
        <button type="button" data-food={food.id} aria-expanded={open} aria-controls={mounted ? foodDetailId(food.id) : undefined}>
          {food.name}
          {note ? <small> {note}</small> : null}
        </button>
      </th>
      <td>{food.kcalPer100 > 0 && food.kcalPer100 < 0.5 ? "< 1" : whole.format(food.kcalPer100)}</td>
      <td>{one.format(food.proteinPer100)}</td>
      <td>{one.format(food.carbsPer100)}</td>
      <td>{one.format(food.fatPer100)}</td>
    </tr>
  );
});
