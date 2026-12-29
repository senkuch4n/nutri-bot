"use client";

import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import Image from "next/image";
import { ChevronLeft, Minus, Plus } from "lucide-react";
import {
  RECIPE_TAG_LABELS,
  RECIPE_TYPE_LABELS,
  joinListEs,
  linkRecipeSteps,
  portionLimits,
  readEnergy,
  readFoodName,
  recipePhotoCreditText,
  recipeSourceText,
  recipeSteps,
  scaleHousehold,
  scaledIngredientAmount,
  stepYieldPortions,
} from "@nutri-bot/core";
import type { RecipeReading as Reading } from "@nutri-bot/db/domain";
import { BrandSurface } from "@/components/brand-surface";
import { Button, ButtonLink, cn } from "@/components/ui";
import { recipePhotoUrl, type RecipeCardView } from "@/lib/recipe-view";
import { Pace, arrive } from "@/lib/soft-focus";
import { upTo1, whole } from "../alimentos/food-item";
import { MENU_COLUMN, MenuPane, type MenuPaneHandle } from "../plantillas/menu-pane";
import { MenuSwap } from "../plantillas/swap";
import { useEditRecipe } from "./new-recipe-context";
import { StepButton } from "./recipe-stepper";

export type RecipeReadingView = Reading & Pick<RecipeCardView, "photoUrl" | "importLabel">;

const TITLE = "recipe-title";
const MACROS = [
  { key: "protein", label: "Proteínas" },
  { key: "carbs", label: "Carbohidratos" },
  { key: "fat", label: "Grasas" },
] as const;

/** La receta elegida. Al pasar a otra cambia de foco como los menús de Plantillas (MenuSwap). Editar es otra pantalla. */
export function RecipeReader({ ref, recipe, index, still, onBack, layer }: {
  ref: RefObject<MenuPaneHandle | null>;
  recipe: RecipeReadingView;
  /** Lugar en la lista: dice hacia qué lado se avanza. */
  index: number;
  /** El cambio no se ve (teléfono, con la lista adelante). */
  still: boolean;
  onBack: () => void;
  layer: RefObject<HTMLDivElement | null>;
}) {
  const draft = recipe.status === "DRAFT";

  function toTop() {
    const pane = ref.current;
    if (pane?.scroller) pane.scroller.scrollTop = 0;
    // El nombre de la barra ya es el nuevo: el anterior se va en su copia (MenuSwap) y este se apaga sin mostrarse.
    const name = pane?.bar?.querySelector<HTMLElement>("[data-bar-title]");
    if (!pane || !name) return;
    name.style.transition = "none";
    pane.measure();
    void name.offsetWidth;
    name.style.transition = "";
  }

  return (
    <MenuPane
      ref={ref}
      title={recipe.name}
      titleId={TITLE}
      before={
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Volver a la lista" className="size-11 shrink-0 rounded-full md:hidden [&_svg]:size-[1.375rem]">
          <ChevronLeft strokeWidth={1.75} aria-hidden />
        </Button>
      }
      actions={
        draft ? (
          <ButtonLink href={`/recetas/revisar/${recipe.id}`} className={ACTION}>
            Terminar
          </ButtonLink>
        ) : (
          <EditButton id={recipe.id} />
        )
      }
    >
      <MenuSwap id={recipe.id} index={index} layer={layer} pane={ref} still={still} onSwap={toTop} className={cn(MENU_COLUMN, "recipe-column")}>
        <RecipePage key={recipe.id} recipe={recipe} />
      </MenuSwap>
    </MenuPane>
  );
}

const ACTION =
  "mr-2 h-11 shrink-0 rounded-full bg-[var(--brand-soft)] px-4 text-[var(--brand)] hover:bg-[oklch(0.48_calc(0.11*var(--brand-chroma))_var(--brand-hue)/0.18)] pressed:bg-[oklch(0.48_calc(0.11*var(--brand-chroma))_var(--brand-hue)/0.22)] lg:h-9";

/** De acá nace el modal (edit-recipe-modal.tsx lo busca por `data-edit-recipe`). */
function EditButton({ id }: { id: string }) {
  const edit = useEditRecipe();
  const [opening, setOpening] = useState(false);
  const prepare = () => edit?.prepare(id);
  return (
    <ButtonLink
      href={`/recetas/${id}`}
      data-edit-recipe
      aria-busy={opening || undefined}
      // Al acercarse se la va trayendo: al hacer clic el modal ya tiene con qué abrirse.
      onPointerEnter={prepare}
      onPointerDown={prepare}
      onFocus={prepare}
      onClick={(e) => {
        // Con una tecla modificadora es un enlace común: se abre en otra pestaña.
        if (!edit || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (opening) return;
        setOpening(true);
        void edit.open(id).finally(() => setOpening(false));
      }}
      className={cn(ACTION, "transition-opacity aria-busy:opacity-60 aria-busy:delay-150")}
    >
      Editar
    </ButtonLink>
  );
}

function RecipePage({ recipe }: { recipe: RecipeReadingView }) {
  const { perPortion, yieldPortions, ingredients } = recipe;
  const steps = useMemo(() => linkRecipeSteps(recipeSteps(recipe.preparation), ingredients), [recipe.preparation, ingredients]);
  const [portions, setPortions] = useState(yieldPortions ?? 1);
  const factor = yieldPortions ? portions / yieldPortions : 1;
  /** El paso que se está mirando: lo que no usa pierde el foco. */
  const [looking, setLooking] = useState<number | null>(null);
  const lit = looking === null ? null : (steps[looking]?.uses ?? null);

  const about = [...recipe.tags.map((t) => RECIPE_TAG_LABELS[t]), perPortion ? `${upTo1.format(perPortion.fiber)} g de fibra por porción` : null].filter(Boolean).join(" · ");
  const credits = [recipe.importLabel, recipeSourceText(recipe.sourceName), recipe.photoId ? recipePhotoCreditText(recipe.photoCredit) : null].filter(Boolean).join(" · ");
  const tips = recipe.tips?.trim();

  return (
    <>
      <header data-part>
        {recipe.type ? <p className="text-callout text-muted-foreground">{RECIPE_TYPE_LABELS[recipe.type]}</p> : null}
        <h2
          id={TITLE}
          data-big-title
          className={cn("mt-1 w-fit text-balance font-semibold [overflow-wrap:anywhere]", recipe.name.length > 60 ? "text-title-2 font-semibold" : "text-title-1 font-semibold md:text-large-title md:font-semibold")}
        >
          {recipe.name}
        </h2>
        {about ? <p className="mt-1.5 text-muted-foreground">{about}</p> : null}
      </header>

      <div data-part className="food-energy mt-5">
        <EnergyCard recipe={recipe} />
      </div>

      <div className="recipe-cook mt-8">
        <div data-lit={lit?.length ? "" : undefined}>
          {ingredients.length > 0 ? (
            <section data-part aria-labelledby="recipe-ingredients">
              <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 lg:min-h-9">
                <h3 id="recipe-ingredients" className="text-headline font-semibold">Ingredientes</h3>
                {yieldPortions ? <Portions portions={portions} yields={yieldPortions} onChange={setPortions} /> : null}
              </div>
              <Ingredients recipe={recipe} factor={factor} lit={lit} />
            </section>
          ) : null}
          {steps.length > 0 || tips ? (
            <div data-part>
              {steps.length > 0 ? (
                <section aria-labelledby="recipe-steps">
                  <h3 id="recipe-steps" className="flex min-h-11 items-center text-headline font-semibold lg:min-h-9">Preparación</h3>
                  <ol className="recipe-steps">
                    {steps.map(({ parts }, i) => (
                      <li key={i} onPointerEnter={(e) => (e.pointerType === "mouse" ? setLooking(i) : undefined)} onPointerLeave={() => setLooking(null)}>
                        <span aria-hidden>{i + 1}</span>{" "}
                        <span>
                          {parts.map(({ text, ingredient }, n) =>
                            ingredient === null ? (
                              text
                            ) : (
                              <span key={n}>
                                <strong>{text}</strong> <Soft className="recipe-step-amount" text={gramsText(ingredients[ingredient]!.grams!, factor)} />
                              </span>
                            ),
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                </section>
              ) : null}
              {tips ? (
                <section className={cn("recipe-tip", steps.length > 0 && "mt-5")}>
                  <h3 className="font-semibold">Tips y conservación</h3>
                  <p className="mt-0.5 whitespace-pre-line text-pretty text-muted-foreground">{tips}</p>
                </section>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {credits ? <p data-part className="mt-8 text-footnote text-muted-foreground">{credits}</p> : null}
    </>
  );
}

/** Cuánta energía tiene una porción y de dónde viene: la tarjeta de Alimentos. La foto, si hay, se funde en su nube. */
function EnergyCard({ recipe: { perPortion, portionHousehold, photoId } }: { recipe: RecipeReadingView }) {
  const [broken, setBroken] = useState(false);
  const photo = photoId && !broken ? <Photo src={recipePhotoUrl(photoId, "panel", "full")} onBroken={() => setBroken(true)} /> : null;
  const surface = cn("rounded-[1.75rem] more-contrast:border more-contrast:border-input", photo && "recipe-pictured");
  if (!perPortion) {
    return (
      <BrandSurface className={cn(surface, "flex min-h-40 flex-col justify-end p-6")}>
        {photo}
        <p className="text-title-3 font-semibold">Falta cuántas porciones rinde</p>
        <p className="mt-1 text-foreground/80">Con ese dato se calculan las kcal y los macros.</p>
      </BrandSurface>
    );
  }
  const { text, percent, main } = readEnergy({ ...perPortion, alcohol: 0 });
  const kcal = whole.format(perPortion.kcal);
  const portion = portionHousehold?.trim();
  return (
    <BrandSurface className={cn(surface, "food-card")}>
      {photo}
      <div className="food-total">
        {portion ? (
          <p className="recipe-portion">{/porci[oó]n/i.test(portion) ? portion : `Porción: ${portion}`}</p>
        ) : null}
        <p>
          <strong className={cn(kcal.length > 4 && "food-kcal-long")}>{kcal}</strong> <span>kcal por porción</span>
        </p>
      </div>
      <div className="food-made">
        <p>{text}</p>
        <dl>
          {MACROS.map(({ key, label }) => (
            <div key={key} data-main={main.includes(key) ? "" : undefined}>
              <dt>{label}</dt> <dd>{percent[key]} %</dd>{" "}
              <dd>
                {upTo1.format(perPortion[key])} <small>g</small>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </BrandSurface>
  );
}

/** La foto y su copia desenfocada, que la sigue hacia abajo hasta que solo queda la nube. */
function Photo({ src, onBroken }: { src: string; onBroken: () => void }) {
  const [ready, setReady] = useState(false);
  const picture = { src, alt: "", fill: true, unoptimized: true, sizes: "48rem" } as const;
  return (
    <span aria-hidden className="recipe-photo" data-ready={ready ? "" : undefined}>
      <Image {...picture} />
      <Image {...picture} onLoad={() => setReady(true)} onError={onBroken} />
    </span>
  );
}

function Portions({ portions, yields, onChange }: { portions: number; yields: number; onChange: (portions: number) => void }) {
  const { min, max } = portionLimits(yields);
  const turn = (way: 1 | -1) => onChange(stepYieldPortions(portions, way, yields));
  return (
    <div role="group" aria-label="Porciones para calcular las cantidades" className="recipe-portions">
      <StepButton label="Una porción menos" atLimit={portions <= min} onClick={() => turn(-1)}>
        <Minus aria-hidden />
      </StepButton>
      <output aria-live="polite">
        {upTo1.format(portions)} {portions === 1 ? "porción" : "porciones"}
      </output>
      <StepButton label="Una porción más" atLimit={portions >= max} onClick={() => turn(1)}>
        <Plus aria-hidden />
      </StepButton>
    </div>
  );
}

function Ingredients({ recipe: { ingredients, uncounted }, factor, lit }: { recipe: RecipeReadingView; factor: number; lit: readonly number[] | null }) {
  const all = ingredients.map((ing, at) => ({ ...ing, at }));
  const toTaste = all.filter((ing) => ing.noQuantity);
  const used = (at: number) => (lit?.includes(at) ? "" : undefined);
  return (
    <>
      <ul className="recipe-ingredients">
        {all.filter((ing) => !ing.noQuantity).map((ing) => {
          const { main } = readFoodName(ing.name);
          const named = ing.name.startsWith(main);
          const grams = ing.grams !== null && ing.grams > 0 ? ing.grams : null;
          // Para otras porciones también se dice la medida, si se la puede decir con verdad.
          const household = grams !== null && ing.household ? (scaleHousehold(ing.household, factor) ?? "") : null;
          return (
            <li key={ing.at} data-used={used(ing.at)}>
              <span>
                {/* Tal como se guardó; lo que lo califica, más suave. */}
                {named ? main : ing.name}
                {named && main !== ing.name ? <span className="text-muted-foreground">{ing.name.slice(main.length)}</span> : null}
                {/* Si no se la puede decir, deja su lugar: nada se corre. */}
                {household !== null ? <Soft className="recipe-household" text={household || " "} /> : null}
              </span>{" "}
              {grams !== null ? (
                <Soft className="recipe-grams" text={gramsText(grams, factor)} />
              ) : (
                <Soft className={ing.household ? "recipe-grams" : "text-muted-foreground"} text={scaledIngredientAmount(ing, factor) || "Sin cantidad"} />
              )}
            </li>
          );
        })}
        {toTaste.length > 0 ? (
          <li data-used={toTaste.some(({ at }) => lit?.includes(at)) ? "" : undefined} className="text-muted-foreground">
            A gusto: {toTaste.map(({ name }) => name).join(" · ")}
          </li>
        ) : null}
      </ul>
      {uncounted.length > 0 ? (
        <p className="mt-2 text-pretty text-callout">
          Los macros no cuentan: {joinListEs(uncounted)}. {uncounted.length === 1 ? "Le" : "Les"} falta el alimento o los gramos.
        </p>
      ) : null}
    </>
  );
}

/** Los gramos para `factor` veces la receta. En la original, tal como se cargaron; en otra, desde 10 van enteros. */
function gramsText(grams: number, factor: number): string {
  const scaled = grams * factor;
  return `${(factor !== 1 && scaled >= 9.95 ? whole : upTo1).format(scaled)} g`;
}

const FOCUS = { x: 0, y: 0, blur: 6 };

/** Un dato que, al cambiar, toma el foco en su lugar. Apretando seguido, cada número se ve ya. */
function Soft({ text, className }: { text: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pace] = useState(() => new Pace());
  const was = useRef(text);
  useLayoutEffect(() => {
    if (was.current === text) return;
    was.current = text;
    if (!pace.hurried()) arrive(ref.current!, FOCUS);
  }, [text, pace]);
  return (
    <span ref={ref} className={className}>
      {text}
    </span>
  );
}
