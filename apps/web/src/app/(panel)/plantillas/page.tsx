import { PLAN_IMPORT_TEXT, planSearchText, planShape } from "@nutri-bot/core";
import { listTemplatesWithMeals } from "@nutri-bot/db/domain";
import { itemLabel } from "@/components/weekly-menu/labels";
import { toMealView } from "@/lib/meal-view";
import { requirePageContext } from "@/lib/tenant-context";
import { TEMPLATES_FRAME } from "./templates-frame";
import { TemplatesView, type TemplateView } from "./templates-view";

export const dynamic = "force-dynamic";

type Template = Awaited<ReturnType<typeof listTemplatesWithMeals>>[number];

/** HU-020: "Importada de PDF · sin revisar / · revisada" (publicada: solo "Importada de PDF"). */
function importedLabel({ origin, status, reviewedAt }: Template): string | null {
  if (origin !== "IMPORT") return null;
  if (status === "PUBLISHED") return PLAN_IMPORT_TEXT.importedPublished;
  return reviewedAt ? PLAN_IMPORT_TEXT.importedReviewed : PLAN_IMPORT_TEXT.importedUnreviewed;
}

function toView(template: Template): TemplateView {
  // Las mismas kcal que la plantilla abierta: salen de la misma conversión.
  const meals = toMealView(template.meals);
  return {
    id: template.id,
    title: template.title,
    draft: template.status === "DRAFT",
    imported: importedLabel(template),
    updatedAt: template.updatedAt,
    searchText: planSearchText({ title: template.title, notes: template.notes, foods: meals.flatMap((meal) => meal.items.map(itemLabel)) }),
    shape: planShape({
      status: template.status,
      meals: meals.map((meal) => ({
        ...meal,
        items: meal.items.map(({ id, weekday, macros, recipe }) => ({ id, weekday, macros, incomplete: recipe?.macrosIncomplete })),
      })),
    }),
  };
}

export default async function PlantillasPage() {
  const access = await requirePageContext();
  const templates = await listTemplatesWithMeals(access.tenantId);

  return (
    // Acento en negro, como el resto del panel rediseñado (globals.css, .ink-accent).
    <div className={`ink-accent ${TEMPLATES_FRAME}`}>
      <TemplatesView templates={templates.map(toView)} />
    </div>
  );
}
