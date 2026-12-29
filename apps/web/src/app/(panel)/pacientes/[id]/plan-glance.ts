import { WEEKDAY_LABELS, formatPlanKcal, type Macros, type Weekday } from "@nutri-bot/core";
import { templateShape, type TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { menuViewOf } from "@/app/(panel)/plantillas/to-menu-view";
import { menuUnit, servingOn } from "@/app/(panel)/plantillas/menu-view";

export interface PlanGlanceColumn {
  key: string;
  label: string;
  /** "408 kcal"; null si no se sabe. */
  kcal: string | null;
  /** Los alimentos; en una semana, ninguno. */
  foods: string[];
}

/** El plan de un vistazo, para la pestaña Plan de la ficha: solo datos planos. */
export interface PlanGlance {
  /** Sin formato; null si no se sabe. */
  kcal: number | null;
  /** "kcal por día" */
  unit: string;
  macros: Pick<Macros, "protein" | "carbs" | "fat"> | null;
  /** Las comidas del día o, si cambia cada día, los siete días. */
  columns: PlanGlanceColumn[];
}

const kcalText = (kcal: number | null) => (kcal === null ? null : `${formatPlanKcal(kcal)} kcal`);

/** "Leche parcialmente descremada fluida, sin fortificación" → "Leche parcialmente descremada fluida". */
const shortName = (name: string) => name.split(",")[0]!.trim() || name;

export function planGlance(plan: { id: string; title: string }, meals: TemplateMeal[]): PlanGlance {
  const view = menuViewOf({ ...plan, notes: null, draft: false, imported: false, notices: 0, texts: [] }, meals);
  const shape = templateShape("PUBLISHED", meals);
  return {
    kcal: shape.kcal,
    unit: menuUnit(view),
    macros: shape.macros && { protein: shape.macros.protein, carbs: shape.macros.carbs, fat: shape.macros.fat },
    columns: shape.weekly
      ? shape.days.map((day) => ({
          key: day.weekday!, label: WEEKDAY_LABELS[day.weekday as Weekday].long, kcal: kcalText(day.kcal), foods: [],
        }))
      : view.meals.map((meal) => {
          const { kcal, foods } = servingOn(meal, "MON");
          return { key: meal.id, label: meal.name, kcal: kcalText(kcal), foods: foods.map(({ name }) => shortName(name)) };
        }),
  };
}

interface Dated {
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  updatedAt: Date;
}

/** El plan que va en grande: el activo y, si no hay, el borrador en el que se está trabajando. Uno archivado, nunca. */
export function mainPlan<T extends Dated>(plans: readonly T[]): T | null {
  const latest = (status: Dated["status"]) =>
    plans.filter((plan) => plan.status === status).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
  return latest("ACTIVE") ?? latest("DRAFT") ?? null;
}
