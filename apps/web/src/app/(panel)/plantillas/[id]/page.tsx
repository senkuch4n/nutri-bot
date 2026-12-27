import { notFound } from "next/navigation";
import { getTemplate, getTenantProfessional, listFoods, listMeasuresForPicker } from "@nutri-bot/db/domain";
import { parseTemplateHints, planEditedText } from "@nutri-bot/core";
import { TemplateEditor } from "@/components/template-editor/template-editor";
import { parseDayParam } from "@/components/weekly-menu/day-param";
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
  const shape = templateShape(template.status, meals);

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
        shape={shape}
        meals={meals}
        foods={foods.map((f) => ({ id: f.id, name: f.name, group: f.group, source: f.source, kcalPer100: Number(f.kcalPer100) }))}
        measures={measures}
        sections={template.sections.map(({ id: sectionId, title, body }) => ({ id: sectionId, title, body }))}
        hints={parseTemplateHints(template.importHints)}
        // Sin ?dia=, el primer día con algo cargado; en una recién creada, el lunes para empezar.
        initialDay={parseDayParam(query.dia) ?? shape.days.find((day) => day.meals.length > 0)?.weekday ?? "MON"}
        initialMeal={typeof query.comida === "string" ? query.comida : null}
      />
    </div>
  );
}
