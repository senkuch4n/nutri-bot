"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { hrefWithItem } from "@/lib/use-open-item";
import { notify } from "@/lib/notify";
import { loadRecipeAction, type RecipeToEdit } from "./edit-actions";
import { EditRecipeContext, type EditRecipe } from "./new-recipe-context";
import { RecipeForm } from "./recipe-form";
import { useRecipeModal } from "./recipe-modal";

const PARAM = "editar";
const OPEN_ERROR = "No se pudo abrir la receta. Probá de nuevo.";

const hrefEditing = (id: string | null) => hrefWithItem(window.location.href, PARAM, id);

/** La biblioteca con el modal de «Editar», que nace de su botón con la receta ya cargada. Su dirección es la de la lista, más `editar`. */
export function EditRecipeModal({ children }: { children: ReactNode }) {
  const router = useRouter();
  const asked = useSearchParams()?.get(PARAM) ?? null;
  const [recipe, setRecipe] = useState<RecipeToEdit | null>(null);
  /** Lo que se está trayendo o ya llegó, para una sola receta. */
  const coming = useRef<{ id: string; data: Promise<RecipeToEdit | null> } | null>(null);
  const editing = useRef<string | null>(null);

  const { open, mounted, dialog } = useRecipeModal({
    there: asked !== null && recipe?.recipe.id === asked,
    path: "",
    // La lista de atrás sigue siendo la misma: solo cambia la dirección, sin volver a pedirla.
    push: () => window.history.pushState(null, "", hrefEditing(editing.current)),
    replace: (href) => window.history.replaceState(null, "", href),
    button: () => document.querySelector<HTMLElement>("[data-edit-recipe]"),
    textAt: () => 16,
    full: true,
    onSaved: (_, route) => {
      route.close();
      router.refresh();
    },
  });

  const [actions] = useState(() => {
    const load = (id: string) => {
      if (coming.current?.id !== id) coming.current = { id, data: loadRecipeAction(id).catch(() => null) };
      return coming.current.data;
    };
    return {
      prepare: (id: string) => void load(id),
      async fetch(id: string) {
        const data = await load(id);
        // Lo próximo que se abra se pide de nuevo: puede haber cambiado.
        coming.current = null;
        if (!data) {
          notify.error(OPEN_ERROR);
          return false;
        }
        editing.current = id;
        setRecipe(data);
        return true;
      },
    };
  });
  const context = useMemo<EditRecipe>(
    () => ({
      prepare: actions.prepare,
      open: async (id) => {
        if (await actions.fetch(id)) open();
      },
    }),
    [actions, open],
  );

  // Con «Adelante» se vuelve a un modal ya cerrado: trae la receta y se abre solo. Al recargar la página, en cambio, se sigue en la lista.
  const arrived = useRef(false);
  useEffect(() => {
    const reloaded = !arrived.current;
    arrived.current = true;
    if (asked === null || editing.current === asked) return;
    const out = () => window.history.replaceState(null, "", hrefEditing(null));
    if (reloaded) out();
    else void actions.fetch(asked).then((ok) => (ok ? undefined : out()));
  }, [asked, actions]);
  // Ya se fue: lo que se había cargado no sirve para la próxima.
  const shown = useRef(false);
  useEffect(() => {
    if (mounted) shown.current = true;
    else if (shown.current && asked === null) {
      shown.current = false;
      editing.current = null;
      setRecipe(null);
    }
  }, [mounted, asked]);

  return (
    <EditRecipeContext.Provider value={context}>
      {children}
      {dialog(recipe ? `Editar ${recipe.recipe.name}` : "Editar receta", recipe ? <RecipeForm key={recipe.recipe.id} {...recipe} dialog /> : null)}
    </EditRecipeContext.Provider>
  );
}
