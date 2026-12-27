import { WEEKDAYS, formatGrams, formatPortions, itemsForDay, measureAmountText, parseTemplateHints, planSearchText } from "@nutri-bot/core";
import type { listTemplatesWithMeals } from "@nutri-bot/db/domain";
import { itemLabel } from "@/components/weekly-menu/labels";
import type { MenuFood, MenuView } from "./menu-view";
import { templateMealShapes, templateMeals, templateShape, type TemplateItem } from "./template-view";

type Template = Awaited<ReturnType<typeof listTemplatesWithMeals>>[number];

function toFood(item: TemplateItem): MenuFood {
  const { id, recipe, measure, quantityGrams, notes } = item;
  const household = recipe?.portionHousehold?.trim();
  return {
    id,
    name: itemLabel(item),
    note: [household ? `1 porción = ${household}` : null, notes?.trim()].filter(Boolean).join(". ") || null,
    amount: recipe ? formatPortions(recipe.portions) : measure ? measureAmountText(measure.qty, measure) : null,
    grams: quantityGrams === null ? null : formatGrams(Number(quantityGrams)),
  };
}

/** Las mismas cuentas que la plantilla abierta: salen de la misma conversión (template-view.ts). */
export function toMenuView(template: Template): MenuView {
  const meals = templateMeals(template.meals);
  const { kind, weekly, optionsOnly, kcal, partial, missing, days } = templateShape(template.status, meals);
  const byDay = WEEKDAYS.map((day) => templateMealShapes(meals, day));
  return {
    id: template.id,
    title: template.title,
    notes: template.notes,
    draft: template.status === "DRAFT",
    imported: template.origin === "IMPORT",
    notices: parseTemplateHints(template.importHints).length,
    searchText: planSearchText({
      title: template.title,
      notes: template.notes,
      meals: meals.map((meal) => meal.name),
      foods: meals.flatMap((meal) => meal.items.map(itemLabel)),
    }),
    shape: { kind, weekly, optionsOnly, kcal, partial, missing },
    meals: meals.map((meal, m) => {
      const perDay = meal.mode === "PER_DAY";
      return {
        id: meal.id,
        name: meal.name,
        perDay,
        options: meal.isOptions,
        servings: WEEKDAYS.slice(0, perDay ? 7 : 1).map((day, d) => {
          const shape = byDay[d]![m]!;
          return { kcal: shape.kcal, partial: shape.partial, foods: itemsForDay(meal, day).map(toFood) };
        }),
      };
    }),
    days: weekly ? days.map((day) => ({ kcal: day.kcal, partial: day.partial })) : null,
    firstDay: days.find((day) => day.meals.length > 0)?.weekday ?? "MON",
    texts: template.sections.map(({ id, title, body }) => ({ id, title, body })),
  };
}
