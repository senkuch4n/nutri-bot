// Un menú propio como contenido de la hoja, en lugar del plan de ejemplo: para ver el diseño con comidas reales. La
// paciente sigue siendo la ficticia; el diseño no guarda nada de esto.
import type { getTemplate } from "@nutri-bot/db/domain";
import { toMealView } from "@/lib/meal-view";
import { SAMPLE_PLAN_INPUT, type SamplePlanInput } from "./sample-plan";

type Template = NonNullable<Awaited<ReturnType<typeof getTemplate>>>;

export function menuPlanInput(template: Pick<Template, "title" | "notes" | "meals" | "sections">): SamplePlanInput {
  return {
    planTitle: template.title,
    planNotes: template.notes,
    patientName: SAMPLE_PLAN_INPUT.patientName,
    generatedAtLabel: SAMPLE_PLAN_INPUT.generatedAtLabel,
    meals: toMealView(template.meals),
    sections: template.sections.map(({ title, body }) => ({ title, body })),
  };
}
