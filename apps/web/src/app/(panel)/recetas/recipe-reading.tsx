"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, ImagePlus, Minus, Plus } from "lucide-react";
import { animateSingleValue, m, useIsPresent, useMotionValue, type MotionValue } from "motion/react";
import {
  RECIPE_TAG_LABELS,
  joinListEs,
  portionLimits,
  portionSizeText,
  recipePhotoCreditText,
  recipeSourceText,
  recipeSteps,
  readFoodName,
  scaleHousehold,
  scaledIngredientAmount,
  stepYieldPortions,
} from "@nutri-bot/core";
import type { RecipeReading as Reading } from "@nutri-bot/db/domain";
import { Button as PrimitiveButton } from "@/components/primitives/button";
import { ButtonLink, cn } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import type { RecipeCardView } from "@/lib/recipe-view";
import { RecipePanel } from "./recipe-panel";
import { FRAME, HEAD_ROW, SIDE_COLUMN } from "./recipes-frame";
import { cascade } from "./recipes-motion";
import { RollingDigits } from "./rolling-digits";

export type RecipeReadingView = Reading & Pick<RecipeCardView, "photoUrl" | "importLabel">;

const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

const noteClass = "text-pretty text-callout text-muted-foreground";
const unitClass = "text-callout font-normal text-muted-foreground";
/** La píldora de las porciones: acá las cambia para leer y, al crear la receta, dice cuánto rinde. */
export const stepperClass = "flex items-center rounded-full bg-secondary p-0.5 more-contrast:outline more-contrast:outline-1 more-contrast:outline-input";
const barButtonClass = "rounded-full";

/**
 * La receta para leerla. Desde md es el lado derecho de la biblioteca, junto al mismo panel, que no se mueve; en el celular es
 * una página con el suyo. Editar es otra pantalla.
 */
export function RecipeReading({
  recipe,
  label,
  open,
  onClose,
  opacity,
  x,
}: {
  recipe: RecipeReadingView;
  label: string | null;
  /** false mientras se va: la biblioteca ya responde. */
  open: boolean;
  onClose: () => void;
  opacity: MotionValue<number>;
  x: MotionValue<number>;
}) {
  const present = useIsPresent();
  const draft = recipe.status === "DRAFT";
  const editHref = draft ? `/recetas/revisar/${recipe.id}` : `/recetas/${recipe.id}`;
  const macros = recipe.perPortion;
  const steps = recipeSteps(recipe.preparation);
  const about = [
    portionSizeText(recipe.portionHousehold),
    macros ? `${upTo1.format(macros.fiber)} g de fibra` : null,
    ...recipe.tags.map((t) => RECIPE_TAG_LABELS[t]),
  ]
    .filter(Boolean)
    .join(" · ");
  // Lo que se lee después de los ingredientes sigue la cascada donde la dejaron.
  const after = recipe.ingredients.length + 2;
  const credits = [recipe.importLabel, recipeSourceText(recipe.sourceName), recipe.photoId ? recipePhotoCreditText(recipe.photoCredit) : null].filter(Boolean);

  return (
    <article
      data-reading={recipe.id}
      aria-label={recipe.name}
      inert={!open || !present}
      className={cn(
        FRAME,
        "absolute inset-0 max-md:overflow-y-auto max-md:overscroll-contain max-md:bg-background max-md:pb-10 max-md:pt-0 md:pointer-events-none",
      )}
    >
      <m.div
        style={{ opacity }}
        className={cn(
          HEAD_ROW,
          "flex items-center gap-2 max-md:material-chrome max-md:sticky max-md:top-0 max-md:z-10 max-md:-mx-6 max-md:mb-2 max-md:h-14 max-md:px-4 md:pointer-events-auto md:sticky md:top-0 md:z-10 [@media(max-height:36rem)]:md:bg-background",
        )}
      >
        <PrimitiveButton data-back type="button" variant="ghost" onClick={onClose} className={cn(barButtonClass, "group/back mr-auto gap-1 pl-2.5 pr-3.5 focus-visible:outline-offset-0 md:-ml-2.5")}>
          <ChevronLeft
            aria-hidden
            className="transition-transform duration-300 ease-out-soft group-hover/back:-translate-x-0.5 group-active/back:-translate-x-1 motion-reduce:transform-none"
          />
          Recetas
        </PrimitiveButton>
        {recipe.photoId ? null : (
          // La foto es lo primero de la pantalla de edición.
          <ButtonLink href={editHref} variant="ghost" className={cn(barButtonClass, "min-w-11", draft ? "[@media(max-width:23.75rem)]:px-0" : "[@media(max-width:23rem)]:px-0")}>
            <ImagePlus aria-hidden />
            {/* En los celulares más angostos queda el ícono: al lado va «Editar» o, más largo, «Terminar». */}
            <span className={draft ? "[@media(max-width:23.75rem)]:sr-only" : "[@media(max-width:23rem)]:sr-only"}>Agregar foto</span>
          </ButtonLink>
        )}
        <ButtonLink
          href={editHref}
          className={cn(
            barButtonClass,
            "bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[oklch(0.48_0.11_var(--brand-hue)/0.18)] pressed:bg-[oklch(0.48_0.11_var(--brand-hue)/0.22)]",
          )}
        >
          {draft ? "Terminar" : "Editar"}
        </ButtonLink>
      </m.div>

      <RecipePanel recipe={recipe} label={label} open className="md:hidden" />

      <m.div
        data-side="reading"
        style={{ opacity, x }}
        className={cn(SIDE_COLUMN, "max-md:mt-7 md:pointer-events-auto md:overflow-y-auto md:pb-12")}
      >
        {/* Ingredientes arriba y pasos abajo; donde sobra ancho van lado a lado, y los renglones no se hacen largos. */}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-11 gap-y-9 [@container_(min-width:58rem)]:grid-cols-[26rem_minmax(0,1fr)] [@container_(min-width:58rem)]:items-start">
          <Ingredients recipe={recipe} about={about} />
          <div className="space-y-9">
            {steps.length > 0 ? (
              <section>
                <h3 style={turn(after)} className="recipe-cascade text-title-3 font-medium">
                  Preparación
                </h3>
                <ol className="mt-4 space-y-5">
                  {steps.map((step, i) => (
                    <li key={i} style={turn(after + 1 + i)} className="recipe-cascade grid grid-cols-[2.75rem_minmax(0,1fr)] items-baseline">
                      <span aria-hidden className="text-[2rem] leading-none tracking-[-0.04em] tabular-nums text-[var(--brand)]">
                        {i + 1}
                      </span>
                      <span className="text-pretty text-body-lg">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            {recipe.tips?.trim() ? (
              <section style={turn(after + steps.length + 1)} className="recipe-cascade">
                <h3 className="text-title-3 font-medium">Tips y conservación</h3>
                <p className="mt-2 whitespace-pre-line text-pretty text-body-lg">{recipe.tips.trim()}</p>
              </section>
            ) : null}
            {credits.length > 0 ? <p className="text-footnote text-muted-foreground">{credits.join(" · ")}</p> : null}
          </div>
        </div>
      </m.div>
    </article>
  );
}

/** Los ingredientes, con la cantidad adelante. Es la única superficie de este lado: la misma tarjeta suave de Inicio y de Pagos. */
function Ingredients({ recipe, about }: { recipe: RecipeReadingView; about: string }) {
  const yields = recipe.yieldPortions;
  const [portions, setPortions] = useState(yields ?? 1);
  const [way, setWay] = useState<1 | -1>(1);
  const pull = useMotionValue(0);
  if (recipe.ingredients.length === 0) return about ? <p className={noteClass}>{about}</p> : null;
  const factor = yields ? portions / yields : 1;
  const { min, max } = portionLimits(yields);
  // En el tope el número cede un poco hacia donde se lo empuja y vuelve: se entiende que no hay más.
  const push = (direction: 1 | -1) => {
    const next = stepYieldPortions(portions, direction, yields);
    if (next === portions) {
      animateSingleValue(pull, direction * 6, {
        ...fades.fast,
        duration: 0.08,
        onComplete: () => animateSingleValue(pull, 0, springs.toggle),
      });
      return;
    }
    setWay(direction);
    setPortions(next);
  };

  const measured = recipe.ingredients.filter((ing) => !ing.noQuantity);
  const toTaste = recipe.ingredients.filter((ing) => ing.noQuantity);

  return (
    <section className="rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-5 more-contrast:border-input md:p-6">
      <div style={turn(0)} className="recipe-cascade">
        <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
          <h3 className="text-title-3 font-medium">Ingredientes</h3>
          {yields ? (
            <div
              role="group"
              aria-label="Porciones para calcular las cantidades"
              className={stepperClass}
            >
              <StepButton label="Una porción menos" atLimit={portions <= min} onClick={() => push(-1)}>
                <Minus aria-hidden />
              </StepButton>
              <output aria-live="polite" className="min-w-[5.25rem] text-center text-callout tabular-nums">
                <m.span className="inline-block" style={{ x: pull }}>
                  <RollingDigits text={upTo1.format(portions)} way={way} /> {portions === 1 ? "porción" : "porciones"}
                </m.span>
              </output>
              <StepButton label="Una porción más" atLimit={portions >= max} onClick={() => push(1)}>
                <Plus aria-hidden />
              </StepButton>
            </div>
          ) : null}
        </div>
        {about ? <p className={cn(noteClass, "mt-1.5")}>{about}</p> : null}
      </div>
      {measured.length > 0 ? (
        <ul className="mt-5 grid gap-x-6 gap-y-4 [@container_(min-width:28rem)]:grid-cols-2 [@container_(min-width:42rem)]:grid-cols-3 [@container_(min-width:58rem)]:grid-cols-2">
          {measured.map((ing, i) => {
            const grams = ing.grams !== null && ing.grams > 0 ? ing.grams : null;
            // Para otras porciones también se dice la medida, si se la puede decir con verdad.
            const household = ing.household ? scaleHousehold(ing.household, factor) : null;
            const { main } = readFoodName(ing.name);
            return (
              <li key={i} style={turn(1 + i)} className="recipe-cascade min-w-0">
                <span className="flex min-h-7 flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  {grams !== null ? (
                    <span className="whitespace-nowrap text-title-2 font-medium tabular-nums">
                      <RollingDigits text={upTo1.format(grams * factor)} way={way} />
                      <span className={unitClass}> g</span>
                    </span>
                  ) : (
                    <span className={ing.household ? "text-title-2 font-medium" : unitClass}>
                      {household ?? (scaledIngredientAmount(ing, factor) || "Sin cantidad")}
                    </span>
                  )}{" "}
                  {grams !== null && ing.household ? (
                    // Si no se la puede decir, deja su lugar: nada se corre.
                    <span className={cn("recipe-measure", household === null && "invisible")}>{household ?? ing.household}</span>
                  ) : null}
                </span>{" "}
                {/* Tal como se guardó; lo que lo califica, más suave. */}
                <span className="mt-0.5 block break-words">
                  {ing.name.startsWith(main) ? main : ing.name}
                  {ing.name.startsWith(main) && main !== ing.name ? <span className="text-muted-foreground">{ing.name.slice(main.length)}</span> : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {toTaste.length > 0 ? (
        <p style={turn(1 + measured.length)} className={cn(noteClass, "recipe-cascade mt-5")}>
          A gusto: {toTaste.map((ing) => ing.name).join(" · ")}
        </p>
      ) : null}
      {recipe.uncounted.length > 0 ? (
        <p style={turn(1 + measured.length)} className="recipe-cascade mt-3 text-pretty text-callout">
          Los macros no cuentan: {joinListEs(recipe.uncounted)}. {recipe.uncounted.length === 1 ? "Le" : "Les"} falta el alimento o los gramos.
        </p>
      ) : null}
    </section>
  );
}

/** Su turno en la cascada (globals.css, .recipe-cascade). */
const turn = (order: number) => ({ "--i": cascade(order) }) as CSSProperties;

export function StepButton({ label, atLimit, onClick, children }: { label: string; atLimit: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={atLimit || undefined}
      onClick={onClick}
      className="press relative grid size-11 place-items-center rounded-full touch-target hover:bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring aria-disabled:opacity-40 aria-disabled:hover:bg-transparent lg:size-9 [&_svg]:size-4"
    >
      {children}
    </button>
  );
}
