import { WEEKDAYS, formatGrams, formatPortions, itemsForDay, measureAmountText, parseTemplateHints, planSearchText } from "@nutri-bot/core";
import type { listTemplatesWithMeals } from "@nutri-bot/db/domain";
import { itemLabel } from "@/components/weekly-menu/labels";
import type { MenuFood, MenuView } from "./menu-view";
import { templateMealShapes, templateMeals, templateShape, type TemplateItem, type TemplateMeal } from "./template-view";

type Template = Awaited<ReturnType<typeof listTemplatesWithMeals>>[number];

/** Lo que un menú dice de sí mismo, además de sus comidas. */
export type MenuAbout = Pick<MenuView, "id" | "title" | "notes" | "draft" | "imported" | "notices" | "texts">;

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

export function toMenuView(template: Template): MenuView {
  const { id, title, notes, status, origin, importHints, sections, meals } = template;
  return menuViewOf({
    id, title, notes, draft: status === "DRAFT", imported: origin === "IMPORT", notices: parseTemplateHints(importHints).length,
    texts: sections.map((section) => ({ id: section.id, title: section.title, body: section.body })),
  }, templateMeals(meals));
}

/** Las mismas cuentas para leerlo y para editarlo: también las usa el editor, con los cambios que todavía se están guardando. */
export function menuViewOf(about: MenuAbout, meals: TemplateMeal[]): MenuView {
  const { kind, weekly, optionsOnly, kcal, partial, missing, days } = templateShape(about.draft ? "DRAFT" : "PUBLISHED", meals);
  const byDay = WEEKDAYS.map((day) => templateMealShapes(meals, day));
  return {
    ...about,
    searchText: planSearchText({
      title: about.title,
      notes: about.notes,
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
  };
}
