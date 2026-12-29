import { EditRecipeModal } from "../edit-recipe-modal";
import { NewRecipeModal } from "../new-recipe-modal";

/** La biblioteca y, encima, sus dos modales: el de «Nueva receta» (ruta interceptada `/recetas/nueva`) y el de «Editar». Recargar la
 *  dirección del primero, o llegar desde otra pantalla, muestra la página completa (`recetas/nueva`). */
export default function RecipesLayout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return (
    <NewRecipeModal modal={modal}>
      <EditRecipeModal>{children}</EditRecipeModal>
    </NewRecipeModal>
  );
}
