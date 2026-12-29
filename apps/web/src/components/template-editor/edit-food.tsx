"use client";

import { useId, type KeyboardEvent } from "react";
import { ChevronDown } from "lucide-react";
import { AnimatePresence, m, useIsPresent } from "motion/react";
import {
  MEASURE_QTY_MAX, MEASURE_QTY_MIN, MEASURE_TEXT, RECIPE_PICKER_TEXT, measureAmountText, measureStepperAriaLabel, stepMeasureQty,
} from "@nutri-bot/core";
import { FoodLine } from "@/app/(panel)/plantillas/menu-parts";
import type { MenuFood } from "@/app/(panel)/plantillas/menu-view";
import type { TemplateItem } from "@/app/(panel)/plantillas/template-view";
import { BrandSurface } from "@/components/brand-surface";
import { PortionStepper } from "@/components/recipe-picker/portion-stepper";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { StepperControl } from "@/components/stepper-control";
import { Button, cn } from "@/components/ui";
import { fades } from "@/lib/motion";
import { recipePhotoUrl } from "@/lib/recipe-view";
import { QUIET_BUTTON } from "./add-food";
import { ItemMacros } from "./item-macros";
import { useOpenHeight } from "./use-open-height";

const STEPPER =
  "-ml-0.5 gap-0 rounded-full bg-background p-0.5 shadow-card [&_button]:size-9 [&_button]:bg-transparent [&_button:hover]:bg-muted [&_button_svg]:size-4 [&>span]:min-w-24 [&>span]:px-1 [&>span]:text-callout [&>span]:font-medium max-md:[&_button]:size-11 [@media(pointer:coarse)]:[&_button]:size-11";

/** Cómo se cambia la cantidad; null si es un texto o son gramos sueltos (se quita y se agrega de nuevo). */
export function Quantity({ item: { recipe, measure }, name, onQuantity, className }: {
  item: Pick<TemplateItem, "recipe" | "measure">;
  name: string;
  onQuantity: (quantity: number) => void;
  className?: string;
}) {
  if (recipe) return <PortionStepper value={recipe.portions} onChange={onQuantity} recipeName={recipe.name} className={cn(STEPPER, className)} />;
  if (!measure) return null;
  return (
    <StepperControl
      value={measure.qty}
      onChange={onQuantity}
      canDecrement={measure.qty > MEASURE_QTY_MIN}
      canIncrement={measure.qty < MEASURE_QTY_MAX}
      step={(direction) => stepMeasureQty(measure.qty, direction)}
      format={(value) => measureAmountText(value, measure)}
      groupLabel={MEASURE_TEXT.qtyGroupAria.replace("{food}", name)}
      minusLabel={measureStepperAriaLabel(-1, name)}
      plusLabel={measureStepperAriaLabel(1, name)}
      className={cn(STEPPER, className)}
    />
  );
}

/** Lo que hay que saber de una receta: "receta, archivada". */
export function recipeNotes(recipe: TemplateItem["recipe"]) {
  if (!recipe) return "";
  return [
    RECIPE_PICKER_TEXT.itemBadge,
    recipe.status === "ARCHIVED" ? RECIPE_PICKER_TEXT.archivedBadge.toLocaleLowerCase("es-AR") : null,
    recipe.macrosIncomplete ? RECIPE_PICKER_TEXT.macrosIncomplete.toLocaleLowerCase("es-AR") : null,
  ].filter(Boolean).join(", ");
}

/**
 * Un alimento, en el mismo renglón en que se lee. Tocarlo lo abre: la cantidad, lo que aporta y «Quitar»; tocarlo de nuevo, o Escape, lo
 * cierra. La flecha dice que se puede, sin depender del mouse.
 */
export function EditFood({ item, food, where, share, open, onToggle, onQuantity, onRemove }: {
  item: TemplateItem;
  food: MenuFood;
  where: string;
  /** Qué parte de la comida es, de 0 a 1; null si no se sabe o es una opción. */
  share: number | null;
  open: boolean;
  onToggle: () => void;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const toolsId = useId();
  const present = useIsPresent();
  const height = useOpenHeight();
  const { macros, recipe } = item;
  const about = recipeNotes(recipe);

  function onKeyDown(event: KeyboardEvent<HTMLLIElement>) {
    // Lo que se abre encima («Ver la cuenta») cierra lo suyo.
    if (event.key !== "Escape" || !open || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
    event.preventDefault();
    onToggle();
    event.currentTarget.querySelector("button")?.focus();
  }

  return (
    <m.li data-item={item.id} inert={!present} onKeyDown={onKeyDown} initial={height.shut} animate={height.open} exit={height.shut} transition={height.transition}>
      <div className={cn("relative isolate -ml-2.5 -mr-7 rounded-2xl max-md:-mr-3", open && "[&_.text-muted-foreground]:text-foreground/80")}>
        {/* La misma nube que la fila elegida de la lista: es lo que se está tocando. */}
        <AnimatePresence initial={false}>
          {open ? (
            <m.span key="cloud" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fades.fast} className="pointer-events-none absolute inset-0 -z-10">
              <BrandSurface as="span" className="block size-full rounded-2xl more-contrast:border more-contrast:border-input forced-colors:border [&>.brand-cloud]:opacity-50" />
            </m.span>
          ) : null}
        </AnimatePresence>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={toolsId}
          onClick={onToggle}
          className={cn(
            "press-none relative block w-full rounded-2xl py-1.5 pl-2.5 pr-7 text-left focus-visible:-outline-offset-2 max-md:py-2.5 max-md:pr-5",
            !open && "hover:bg-overlay-hover pressed:bg-overlay-pressed",
          )}
        >
          <span className="flex items-baseline justify-between gap-2 leading-6 md:gap-6">
            <FoodLine food={food} />
          </span>
          <span data-tool aria-hidden className="absolute right-1.5 top-0 flex h-9 items-center text-muted-foreground max-md:right-0.5 max-md:h-11">
            <ChevronDown strokeWidth={1.75} className={cn("size-3.5 transition-transform duration-release ease-out-soft motion-reduce:transition-none", open && "rotate-180")} />
          </span>
        </button>
        <m.div id={toolsId} inert={!open} initial={false} animate={open ? height.open : height.shut} transition={height.transition}>
          <div className="px-2.5 pb-3 pt-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {recipe?.photoId ? (
                <RecipePhoto photoUrl={recipePhotoUrl(recipe.photoId, "panel")} type={recipe.type} alt="" sizes="40px" className="size-10 w-10 shrink-0 rounded-lg" />
              ) : null}
              <Quantity item={item} name={food.name} onQuantity={onQuantity} />
              <Button type="button" variant="ghost" onClick={onRemove} aria-label={`Quitar ${food.name} de ${where}`} className={cn(QUIET_BUTTON, "-mr-1 ml-auto")}>
                {RECIPE_PICKER_TEXT.remove}
              </Button>
            </div>
            <div className="mt-2 space-y-0.5">
              {about ? <p className="text-subheadline text-muted-foreground">{about}</p> : null}
              {macros ? (
                <ItemMacros name={food.name} macros={macros} share={share} breakdown={item.kcalBreakdown} />
              ) : (
                <p className="text-subheadline text-muted-foreground">Sin kcal: no suma al día.</p>
              )}
            </div>
          </div>
        </m.div>
      </div>
    </m.li>
  );
}
