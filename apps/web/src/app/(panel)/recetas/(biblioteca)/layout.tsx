import { NewRecipeModal } from "../new-recipe-modal";

/** La biblioteca y, encima, el modal de «Nueva receta» (ruta interceptada `/recetas/nueva`). Recargar esa dirección, o llegar
 *  desde otra pantalla, muestra la página completa (`recetas/nueva`). */
export default function RecipesLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return <NewRecipeModal modal={modal}>{children}</NewRecipeModal>;
}
