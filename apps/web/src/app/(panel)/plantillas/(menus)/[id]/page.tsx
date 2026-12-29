import { notFound } from "next/navigation";
import { getTemplate, getTenantProfessional, listFoods, listMeasuresForPicker } from "@nutri-bot/db/domain";
import { parseTemplateHints, planEditedText } from "@nutri-bot/core";
import { TemplateEditor } from "@/components/template-editor/template-editor";
import { toFoodOption } from "@/lib/food-option";
import { requirePageContext } from "@/lib/tenant-context";
import { importedLabel, templateMeals } from "../../template-view";

export const dynamic = "force-dynamic";

export default async function TemplateDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const access = await requirePageContext();
  const template = await getTemplate(id, access.tenantId);
  if (!template) notFound();
  const [foods, measures, { timezone }] = await Promise.all([
    listFoods(access, { activeOnly: true, source: "SARA2" }),
    listMeasuresForPicker(access),
    getTenantProfessional(access.tenantId),
  ]);

  return (
    <TemplateEditor
      template={{
        id: template.id,
        title: template.title,
        notes: template.notes,
        draft: template.status === "DRAFT",
        imported: importedLabel(template),
        edited: planEditedText(template.updatedAt, timezone),
      }}
      meals={templateMeals(template.meals)}
      foods={foods.map(toFoodOption)}
      measures={measures}
      sections={template.sections.map(({ id: sectionId, title, body }) => ({ id: sectionId, title, body }))}
      hints={parseTemplateHints(template.importHints)}
    />
  );
}
