import { planSearchText } from "@nutri-bot/core";
import { listTemplatesWithMeals } from "@nutri-bot/db/domain";
import { itemLabel } from "@/components/weekly-menu/labels";
import { requirePageContext } from "@/lib/tenant-context";
import { importedLabel, templateMeals, templateShape } from "./template-view";
import { TEMPLATES_FRAME } from "./templates-frame";
import { TemplatesView, type TemplateView } from "./templates-view";

export const dynamic = "force-dynamic";

type Template = Awaited<ReturnType<typeof listTemplatesWithMeals>>[number];

function toView(template: Template): TemplateView {
  // Las mismas kcal que la plantilla abierta: salen de la misma conversión.
  const meals = templateMeals(template.meals);
  return {
    id: template.id,
    title: template.title,
    draft: template.status === "DRAFT",
    imported: importedLabel(template),
    searchText: planSearchText({
      title: template.title,
      notes: template.notes,
      meals: meals.map((meal) => meal.name),
      foods: meals.flatMap((meal) => meal.items.map(itemLabel)),
    }),
    shape: templateShape(template.status, meals),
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
