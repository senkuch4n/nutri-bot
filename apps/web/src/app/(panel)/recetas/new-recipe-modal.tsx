"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { NewRecipeContext, useNewRecipe, type NewRecipe, type RecipeFoods } from "./new-recipe-context";
import { RecipeForm } from "./recipe-form";
import { useRecipeModal } from "./recipe-modal";
import { recipesHref } from "./recipes-href";

const NO_USAGE = { plans: 0, templates: 0 };
const NO_FOODS: RecipeFoods = { foods: [], measures: {} };
const PATH = "/recetas/nueva";

/** Lo que trae la ruta del modal: los alimentos para elegir. No se dibuja: el formulario lo pone el diálogo, y así sigue en su lugar
 *  aunque el Atrás del navegador ya haya cambiado de ruta. */
export function NewRecipeFoods({ foods, measures }: RecipeFoods) {
  const modal = useNewRecipe();
  useEffect(() => modal?.setFoods({ foods, measures }), [modal, foods, measures]);
  return null;
}

/**
 * La biblioteca con el modal de «Nueva receta», que nace de su botón. El diálogo vive acá y no en la ruta: así se abre en el acto y ya
 * se puede escribir el nombre; los alimentos llegan después. La segunda vez ya están.
 */
export function NewRecipeModal({ modal, children }: { modal: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const [foods, setFoods] = useState<RecipeFoods | null>(null);
  const savedId = useRef<string | null>(null);
  const { open, dialog } = useRecipeModal({
    there: usePathname() === PATH,
    path: PATH,
    push: (href) => router.push(href, { scroll: false }),
    replace: (href) => router.replace(href, { scroll: false }),
    button: () => document.querySelector<HTMLElement>("[data-new-recipe]"),
    // Es un círculo con el signo más: el texto entra desde su borde.
    textAt: (box) => box.width,
    onSaved: (id, route) => {
      savedId.current = id;
      route.leaveTo(recipesHref("publicadas", id));
    },
  });
  const context = useMemo<NewRecipe>(
    () => ({
      open,
      setFoods,
      takeSaved: (id) => {
        if (savedId.current !== id) return false;
        savedId.current = null;
        return true;
      },
    }),
    [open],
  );
  return (
    <NewRecipeContext.Provider value={context}>
      {children}
      {modal}
      {dialog("Nueva receta", <RecipeForm recipe={null} {...(foods ?? NO_FOODS)} waiting={foods === null} usage={NO_USAGE} dialog />)}
    </NewRecipeContext.Provider>
  );
}
