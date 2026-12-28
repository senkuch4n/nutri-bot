"use client";

import { createContext, useContext } from "react";
import type { Weekday } from "@nutri-bot/core";
import type { DaySelection } from "@/components/weekly-menu/day-selector";
import type { Saves } from "./save-tracker";

/** Lo que el menú que se edita comparte con la pantalla: el día elegido, cómo se vuelve a leerlo y quién lleva la cuenta de lo que se guarda. */
export interface Menus {
  /** El de la dirección; null si no dice ninguno. */
  day: DaySelection | null;
  setDay: (day: DaySelection) => void;
  /** Vuelve a leer el mismo menú, en ese día. */
  done: (day: Weekday | null) => void;
  saves: Saves;
}

export const MenusContext = createContext<Menus | null>(null);

export function useMenus(): Menus {
  const menus = useContext(MenusContext);
  if (!menus) throw new Error("El editor de un menú va adentro de Plantillas (templates-view.tsx).");
  return menus;
}
