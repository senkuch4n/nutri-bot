"use client";

import { createContext, useContext } from "react";
import type { RecipeCatalogFood } from "@nutri-bot/db/domain";
import type { FoodMeasureView } from "@/components/food-measures/types";
import type { ModalGuard } from "./modal-route";

/** Los alimentos para elegir y las medidas caseras de los que tienen. */
export interface RecipeFoods {
  foods: RecipeCatalogFood[];
  measures: Record<string, FoodMeasureView[]>;
}
export interface NewRecipe {
  open: () => void;
  close: () => void;
  /** El formulario avisa si hay cambios o si está guardando. */
  setGuard: (guard: ModalGuard) => void;
  setFoods: (foods: RecipeFoods) => void;
  /** Se guardó: vuelve al botón y la biblioteca abre la receta nueva. */
  saved: (id: string) => void;
  /** ¿Es la que se acaba de crear? Lo dice una sola vez. */
  takeSaved: (id: string) => boolean;
}
export const NewRecipeContext = createContext<NewRecipe | null>(null);

/** null fuera de la biblioteca: el botón es un enlace común y el formulario, la página completa. */
export const useNewRecipe = () => useContext(NewRecipeContext);
