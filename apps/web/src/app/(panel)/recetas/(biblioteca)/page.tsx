import type { RecipeStatusKey } from "@nutri-bot/core";
import { recipeFileTitle } from "@nutri-bot/core/recipe-import";
import { recipesForTenant } from "@nutri-bot/db/domain";
import { toRecipeCardView } from "@/lib/recipe-view";
import { requirePageContext } from "@/lib/tenant-context";
import type { RecipeTab } from "../recipes-href";
import { RecipesView } from "../recipes-view";

export const dynamic = "force-dynamic";

const TAB_STATUS: Record<RecipeTab, RecipeStatusKey> = {
  publicadas: "PUBLISHED",
  revisar: "DRAFT",
  archivadas: "ARCHIVED",
};

function parseTab(raw: string | string[] | undefined): RecipeTab {
  return raw === "revisar" || raw === "archivadas" ? raw : "publicadas";
}

export default async function RecetasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await requirePageContext();
  const recipes = recipesForTenant(access.tenantId);
  const tab = parseTab((await searchParams).estado);
  const [readings, counts] = await Promise.all([recipes.readings(TAB_STATUS[tab]), recipes.counts()]);

  return (
    <RecipesView
      key={tab}
      tab={tab}
      counts={{ publicadas: counts.PUBLISHED, revisar: counts.DRAFT, archivadas: counts.ARCHIVED }}
      recipes={readings.map((r) => ({
        ...r,
        photoUrl: toRecipeCardView(r, "panel").photoUrl,
        importLabel:
          r.status === "DRAFT" && r.importFile
            ? `${recipeFileTitle(r.importFile)}${r.importPage ? ` · pág. ${r.importPage}` : ""}`
            : null,
      }))}
    />
  );
}
