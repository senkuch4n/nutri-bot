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
/** El modal que rodea al formulario, sea el alta o la edición. */
export interface RecipeModal {
  close: () => void;
  /** El formulario avisa si hay cambios o si está guardando. */
  setGuard: (guard: ModalGuard) => void;
  /** Ya no hay nada que perder: se guardó o se archivó. */
  saved: (id: string) => void;
}
export const RecipeModalContext = createContext<RecipeModal | null>(null);
export const useRecipeModalContext = () => useContext(RecipeModalContext);

export interface NewRecipe {
  open: () => void;
  setFoods: (foods: RecipeFoods) => void;
  /** ¿Es la que se acaba de crear? Lo dice una sola vez. */
  takeSaved: (id: string) => boolean;
}
export const NewRecipeContext = createContext<NewRecipe | null>(null);

/** null fuera de la biblioteca: el botón es un enlace común y el formulario, la página completa. */
export const useNewRecipe = () => useContext(NewRecipeContext);

export interface EditRecipe {
  /** Va trayendo la receta: al hacer clic ya está. */
  prepare: (id: string) => void;
  /** Termina cuando el modal ya se abrió, o avisó que no se pudo. */
  open: (id: string) => Promise<void>;
}
export const EditRecipeContext = createContext<EditRecipe | null>(null);
/** null fuera de la biblioteca: el botón es un enlace a la página completa. */
export const useEditRecipe = () => useContext(EditRecipeContext);
