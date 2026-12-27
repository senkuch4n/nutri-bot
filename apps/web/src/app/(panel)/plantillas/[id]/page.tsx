import { notFound } from "next/navigation";
import { getTemplate, getTenantProfessional, listFoods, listMeasuresForPicker } from "@nutri-bot/db/domain";
import { parseTemplateHints, planEditedText } from "@nutri-bot/core";
import { TemplateEditor } from "@/components/template-editor/template-editor";
import { initialDayFor } from "@/components/weekly-menu/day-param";
import { requirePageContext } from "@/lib/tenant-context";
import { importedLabel, templateMeals, templateShape } from "../template-view";
import { TEMPLATES_FRAME } from "../templates-frame";

export const dynamic = "force-dynamic";

export default async function TemplateDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const access = await requirePageContext();
  const template = await getTemplate(id, access.tenantId);
  if (!template) notFound();
  const query = (await searchParams) ?? {};
  const [foods, measures, { timezone }] = await Promise.all([
    listFoods(access, { activeOnly: true, source: "SARA2" }),
    listMeasuresForPicker(access),
    getTenantProfessional(access.tenantId),
  ]);
  const meals = templateMeals(template.meals);

  return (
    <div className={`ink-accent ${TEMPLATES_FRAME}`}>
      <TemplateEditor
        template={{
          id: template.id,
          title: template.title,
          notes: template.notes,
          draft: template.status === "DRAFT",
          imported: importedLabel(template),
          edited: planEditedText(template.updatedAt, timezone),
        }}
        shape={templateShape(template.status, meals)}
        meals={meals}
        foods={foods.map((f) => ({ id: f.id, name: f.name, group: f.group, source: f.source, kcalPer100: Number(f.kcalPer100) }))}
        measures={measures}
        sections={template.sections.map(({ id: sectionId, title, body }) => ({ id: sectionId, title, body }))}
        hints={parseTemplateHints(template.importHints)}
        initialDay={initialDayFor(query.dia, template.meals)}
      />
    </div>
  );
}
