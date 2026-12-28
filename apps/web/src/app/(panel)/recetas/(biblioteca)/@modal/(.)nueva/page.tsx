import { listMeasuresForPicker, recipesForTenant } from "@nutri-bot/db/domain";
import { requirePageContext } from "@/lib/tenant-context";
import { NewRecipeFoods } from "../../../new-recipe-modal";

export const dynamic = "force-dynamic";

/** Lo que necesita el alta adentro del modal; el diálogo y el formulario los pone el layout de la biblioteca. */
export default async function NewRecipeModalPage() {
  const access = await requirePageContext();
  const [foods, measures] = await Promise.all([recipesForTenant(access.tenantId).foods(), listMeasuresForPicker(access)]);
  return <NewRecipeFoods foods={foods} measures={measures} />;
}
