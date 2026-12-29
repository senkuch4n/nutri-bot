"use client";

import { createContext, useContext } from "react";
import type { MealOwnerKind } from "@nutri-bot/db/domain";
import type { Saves } from "@/app/(panel)/plantillas/save-tracker";
import type { AddMealItemResult } from "@/components/food-measures/types";

type Send<T = void> = (form: FormData) => Promise<T>;

/** De quién son las comidas que se editan: un menú de Plantillas o el plan de un paciente. Las piezas son las mismas; cambian las actions. */
export interface MenuOwner {
  kind: MealOwnerKind;
  id: string;
  /** Cómo lo llaman los formularios. */
  field: "planId" | "templateId";
  saves: Saves;
  addMeal: Send;
  deleteMeal: Send;
  addItem: Send<AddMealItemResult | void>;
  deleteItem: Send;
}

export const MenuOwnerContext = createContext<MenuOwner | null>(null);

export function useMenuOwner(): MenuOwner {
  const owner = useContext(MenuOwnerContext);
  if (!owner) throw new Error("Falta de quién son las comidas (MenuOwnerContext).");
  return owner;
}
