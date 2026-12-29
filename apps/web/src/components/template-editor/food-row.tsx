"use client";

import { m, useIsPresent } from "motion/react";
import { RECIPE_PICKER_TEXT, formatMacroAmount, formatMacrosLine } from "@nutri-bot/core";
import type { MenuFood } from "@/app/(panel)/plantillas/menu-view";
import type { TemplateItem } from "@/app/(panel)/plantillas/template-view";
import { KcalBreakdownPopover } from "@/components/kcal-breakdown-popover";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { Button, cn } from "@/components/ui";
import { recipePhotoUrl } from "@/lib/recipe-view";
import { QUIET_BUTTON } from "./add-food";
import { Quantity, recipeNotes } from "./edit-food";
import { useOpenHeight } from "./use-open-height";

/** Un alimento con todo a la vista: qué aporta, cuánto y «Quitar». En un plan se ajustan muchos seguidos; en Plantillas se abre (EditFood). */
export function FoodRow({ item, food, where, onQuantity, onRemove }: {
  item: TemplateItem;
  food: MenuFood;
  where: string;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const present = useIsPresent();
  const height = useOpenHeight();
  const { macros, recipe, kcalBreakdown } = item;
  const steps = Boolean(recipe || item.measure);
  const about = recipeNotes(recipe);
  return (
    <m.li data-item={item.id} inert={!present} initial={height.shut} animate={height.open} exit={height.shut} transition={height.transition} className="plan-food">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
        {recipe?.photoId ? (
          <RecipePhoto photoUrl={recipePhotoUrl(recipe.photoId, "panel")} type={recipe.type} alt="" sizes="40px" className="size-10 w-10 shrink-0 rounded-lg" />
        ) : null}
        <div data-flip={`food:${food.id}`} className="min-w-0 flex-[1_1_15rem] [overflow-wrap:anywhere]">
          <p className="leading-6">
            {food.name}
            {food.note ? <span className="ml-2 text-subheadline text-muted-foreground">{food.note}</span> : null}
          </p>
          <p className="text-subheadline tabular-nums text-muted-foreground">
            {!macros ? "Sin kcal: no suma al día." : kcalBreakdown ? (
              <>
                <KcalBreakdownPopover kcal={macros.kcal} breakdown={kcalBreakdown} itemName={food.name} />
                {formatMacrosLine(macros, { includeFiber: true }).slice(formatMacroAmount(macros.kcal, "kcal").length)}
              </>
            ) : formatMacrosLine(macros, { includeFiber: true })}
            {about ? `, ${about}` : null}
          </p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2 max-sm:ml-0 max-sm:w-full">
          {food.grams || (food.amount && !steps) ? (
            <span className={cn("whitespace-nowrap tabular-nums", steps && "text-subheadline text-muted-foreground")}>{steps ? food.grams : [food.amount, food.grams].filter(Boolean).join(" ")}</span>
          ) : null}
          <Quantity item={item} name={food.name} onQuantity={onQuantity} className="ml-0 bg-secondary shadow-none [&_button:hover]:bg-background" />
          <Button type="button" variant="ghost" onClick={onRemove} aria-label={`Quitar ${food.name} de ${where}`} className={cn(QUIET_BUTTON, "-mr-3 max-sm:ml-auto")}>
            {RECIPE_PICKER_TEXT.remove}
          </Button>
        </div>
      </div>
    </m.li>
  );
}
