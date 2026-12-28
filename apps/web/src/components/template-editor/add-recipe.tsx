"use client";

import Link from "next/link";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { Check, LoaderCircle, Plus } from "lucide-react";
import { m } from "motion/react";
import {
  RECIPE_PICKER_TEXT, WEEKDAYS, WEEKDAY_LABELS, addAriaLabel, addButtonLabel, daysMissingRecipe, formatIngredientAmount, formatMacroAmount,
  formatPlanKcal, pickerScope, recipeAddedMessage, recipeSteps, recipeYieldText, suggestRecipes, type PickerScope, type Weekday,
} from "@nutri-bot/core";
import type { RecipePreview } from "@nutri-bot/db/domain";
import type { TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { getRecipePreviewAction } from "@/app/(panel)/recipe-picker-actions";
import { BrandSurface } from "@/components/brand-surface";
import { MorphModal } from "@/components/morph-modal";
import { ToggleGroup, ToggleGroupItem } from "@/components/primitives/toggle-group";
import { Skeleton } from "@/components/primitives/skeleton";
import { usePickerRecipes } from "@/components/recipe-picker/use-picker-recipes";
import { useRecipeItemActions } from "@/components/recipe-picker/use-recipe-item-actions";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { Button, Field, Input, cn } from "@/components/ui";
import type { RecipeCardView } from "@/lib/recipe-view";

const T = RECIPE_PICKER_TEXT;
const LINK = "font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-current";

interface AddRecipeProps {
  templateId: string;
  meal: TemplateMeal;
  /** Día elegido de una semana; null si el menú es un solo día. */
  day: Weekday | null;
  hidden: boolean;
}

/**
 * Las recetas para una comida: primero las de ese momento del día, y todas a un toque. Tocar una la abre en otro modal que nace de su fila;
 * el «+» la suma y la lista queda abierta para seguir. Es de Plantillas: en el plan de un paciente, que se mide contra su objetivo, está
 * RecipePickerSheet.
 */
export function AddRecipe({ templateId, meal, day, hidden }: AddRecipeProps) {
  const recipes = usePickerRecipes(true);
  const [query, setQuery] = useState("");
  /** La receta que se está mirando, y la fila de la que nace. Se conserva al cerrar, para volver a ella. */
  const [seen, setSeen] = useState<{ card: RecipeCardView; row: HTMLElement } | null>(null);
  const [reading, setReading] = useState(false);
  const [marked, setMarked] = useState<Weekday[]>([]);
  const list = useRef<HTMLDivElement>(null);
  const searched = useDeferredValue(query);
  const { fitting, others } = useMemo(() => suggestRecipes(recipes.cards ?? [], meal.name, searched), [recipes.cards, meal.name, searched]);
  // Sin día elegido el menú es uno solo; con día, `pickerScope` necesita saber que es semanal.
  const scope: PickerScope = day === null ? { kind: "PLAN" } : pickerScope([{ mode: "PER_DAY" }], meal, day, marked);
  const withPhotos = recipes.cards?.some(({ photoUrl }) => photoUrl) ?? false;

  const rows = (cards: readonly RecipeCardView[]) => (
    <ul>
      {cards.map((card) => (
        <RecipeRow
          key={card.id}
          card={card}
          templateId={templateId}
          meal={meal}
          scope={scope}
          withPhoto={withPhotos}
          onRead={(row) => {
            setSeen({ card, row });
            setReading(true);
          }}
        />
      ))}
    </ul>
  );

  return (
    <div data-add-panel hidden={hidden} className="min-h-0 flex-1 flex-col [&:not([hidden])]:flex">
      {recipes.cards?.length === 0 && recipes.status === "ready" ? (
        <p className="pb-1 text-body text-muted-foreground">
          {T.emptyCatalog} <Link href="/recetas" className={LINK}>{T.goToRecipes}</Link>
        </p>
      ) : (
        <>
          <Field label="Receta">
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                if (list.current) list.current.scrollTop = 0;
              }}
              type="search"
              autoComplete="off"
              spellCheck={false}
              aria-label={T.searchLabel}
              placeholder="Nombre o ingrediente"
              className="max-md:h-11 [&::-webkit-search-cancel-button]:hidden"
            />
          </Field>
          {scope.kind === "DAYS" ? <Days focus={scope.focusDay} days={scope.days} onChange={setMarked} /> : null}
          <p role="status" className="sr-only">{searched.trim() ? `${fitting.length + others.length} recetas` : ""}</p>
          {/* Con scroll propio: el buscador sigue a la vista. */}
          <div ref={list} className="recipe-choices -mx-2.5 mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {recipes.cards === null ? (
              recipes.status === "error" ? (
                <p role="alert" className="flex items-center justify-between gap-3 px-2.5 py-2 text-body text-muted-foreground">
                  {T.loadError}
                  <Button type="button" variant="ghost" onClick={recipes.retry} className="rounded-full max-md:h-11">{T.retry}</Button>
                </p>
              ) : (
                <Loading />
              )
            ) : fitting.length + others.length === 0 ? (
              <p className="px-2.5 py-3 text-body text-muted-foreground">
                {T.noResultsQuery.replace("{query}", searched.trim())}{" "}
                <a href="/recetas/nueva" target="_blank" rel="noopener" aria-label={T.createRecipeAria} className={LINK}>{T.createRecipe}</a>
              </p>
            ) : fitting.length === 0 ? (
              rows(others)
            ) : (
              <>
                <Heading>Para esta comida</Heading>
                {rows(fitting)}
                {others.length > 0 ? <Heading>Otras recetas</Heading> : null}
                {rows(others)}
              </>
            )}
          </div>
        </>
      )}
      <MorphModal
        open={reading && !hidden}
        onClose={() => setReading(false)}
        origin={seen?.row ?? null}
        title={seen?.card.name ?? ""}
        titleId="name"
        className="w-[min(100%,36rem)] [--tall:39rem]"
      >
        {seen ? <Recipe key={seen.card.id} card={seen.card} templateId={templateId} meal={meal} scope={scope} onDone={() => setReading(false)} /> : null}
      </MorphModal>
    </div>
  );
}

const Heading = ({ children }: { children: string }) => (
  <h4 className="px-2.5 pb-1 pt-3 text-subheadline text-muted-foreground first:pt-1">{children}</h4>
);

function Loading() {
  return (
    <div aria-hidden className="space-y-5 px-2.5 py-3">
      {["w-44", "w-56", "w-40", "w-48"].map((width) => (
        <div key={width} className="flex items-center justify-between">
          <Skeleton className={cn("h-4 bg-fill-hover", width)} />
          <Skeleton className="h-4 w-16 bg-fill-hover" />
        </div>
      ))}
    </div>
  );
}

/** En una comida que cambia cada día, en cuáles se suma. El que se está editando va siempre. */
function Days({ focus, days, onChange }: { focus: Weekday; days: readonly Weekday[]; onChange: (days: Weekday[]) => void }) {
  const id = useId();
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span id={id} className="text-subheadline text-muted-foreground">{T.daysLabel}</span>
      <ToggleGroup
        type="multiple"
        aria-labelledby={id}
        value={[...days]}
        onValueChange={(next) => onChange(WEEKDAYS.filter((weekday) => next.includes(weekday)))}
        className="gap-0.5"
      >
        {WEEKDAYS.map((weekday) => (
          <ToggleGroupItem
            key={weekday}
            value={weekday}
            aria-label={WEEKDAY_LABELS[weekday].long}
            aria-disabled={weekday === focus || undefined}
            className="h-8 min-w-0 rounded-full px-2.5 text-subheadline font-medium text-muted-foreground data-[state=on]:bg-foreground data-[state=on]:text-background aria-disabled:cursor-default max-md:h-11 max-md:px-2"
          >
            {WEEKDAY_LABELS[weekday].short}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}

interface RecipeTarget {
  card: RecipeCardView;
  templateId: string;
  meal: TemplateMeal;
  scope: PickerScope;
}

/** Sumar una porción de la receta en los días elegidos que todavía no la tienen. */
function useAddRecipe({ card, templateId, meal, scope }: RecipeTarget, onAdded?: () => void) {
  const actions = useRecipeItemActions("template", templateId);
  const [pending, startAdd] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // «Agregada» sale de la comida que volvió del servidor: si se quita, se puede sumar de nuevo.
  const items = meal.items.map((item) => ({ weekday: item.weekday, recipeId: item.recipe?.id ?? null }));
  const missing = daysMissingRecipe({ mode: meal.mode, items }, card.id, scope.kind === "DAYS" ? scope.days : WEEKDAYS);
  const added = missing.length === 0;

  function add() {
    if (pending || added) return;
    setError(null);
    const weekdays = scope.kind === "DAYS" ? missing : null;
    startAdd(async () => {
      const message = recipeAddedMessage(card.name, meal.name, scope, weekdays ?? []);
      const result = await actions.add({ mealId: meal.id, recipeId: card.id, weekdays, message });
      if (result.ok) onAdded?.();
      else setError(result.error);
    });
  }
  return { add, added, pending, error, count: scope.kind === "DAYS" ? missing.length : 1 };
}

const kcalText = ({ perPortion }: RecipeCardView) => (perPortion ? `${formatPlanKcal(perPortion.kcal)} kcal` : "Sin kcal");

function RecipeRow({ withPhoto, onRead, ...target }: RecipeTarget & { withPhoto: boolean; onRead: (row: HTMLElement) => void }) {
  const { card, meal, scope } = target;
  const { name, portionHousehold } = card;
  const { add, added, pending, error, count } = useAddRecipe(target);
  return (
    <li>
      <div className="flex items-center gap-1 pr-2.5">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={(event) => {
            // Safari no enfoca un botón al tocarlo, y al cerrar el foco vuelve ahí.
            event.currentTarget.focus({ preventScroll: true });
            onRead(event.currentTarget);
          }}
          className="press-none flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-overlay-hover pressed:bg-overlay-pressed focus-visible:-outline-offset-2"
        >
          {withPhoto ? (
            <RecipePhoto photoUrl={card.photoUrl} type={card.type} alt="" sizes="40px" className="size-10 w-10 shrink-0 rounded-lg [&_svg]:size-5" />
          ) : null}
          <span className="min-w-0 flex-1">
            <span className="block text-body leading-5 [overflow-wrap:anywhere]"><span data-morph-id="name">{name}</span></span>
            {portionHousehold ? <span className="block text-subheadline text-muted-foreground">{portionHousehold}</span> : null}
          </span>
          <span className="shrink-0 whitespace-nowrap text-subheadline tabular-nums text-muted-foreground">{kcalText(card)}</span>
        </button>
        <button
          type="button"
          // Queda en su lugar, y con el foco, cuando ya está agregada.
          aria-disabled={added || undefined}
          aria-busy={pending || undefined}
          aria-label={added ? `${name}, ya agregada` : count > 1 ? `${addButtonLabel(count)}: ${name}` : addAriaLabel(name, meal.name, scope)}
          onClick={add}
          className={cn(
            "press grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-200 max-md:size-11",
            added ? "cursor-default text-success" : "bg-muted text-foreground hover:bg-foreground hover:text-background",
          )}
        >
          {pending ? (
            <LoaderCircle aria-hidden className="size-4 animate-spin" />
          ) : (
            <m.span key={added ? "added" : "add"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="grid place-items-center">
              {added ? <Check aria-hidden strokeWidth={2.25} className="size-[1.125rem]" /> : <Plus aria-hidden strokeWidth={2} className="size-4" />}
            </m.span>
          )}
        </button>
      </div>
      {error ? <p role="alert" className="px-2.5 pb-2 text-subheadline text-destructive">{error}</p> : null}
    </li>
  );
}

/** La receta entera, para decidir, y sumarla desde ahí. */
function Recipe({ onDone, ...target }: RecipeTarget & { onDone: () => void }) {
  const { card, meal } = target;
  const { perPortion, portionHousehold } = card;
  const { add, added, pending, error, count } = useAddRecipe(target, onDone);
  const [recipe, setRecipe] = useState<RecipePreview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    getRecipePreviewAction(card.id)
      .catch(() => ({ ok: false as const, error: T.previewLoadError }))
      .then((result) => {
        if (gone) return;
        if (result.ok) setRecipe(result.recipe);
        else setLoadError(result.error);
      });
    return () => void (gone = true);
  }, [card.id]);
  const yields = recipe && recipeYieldText(recipe.yieldPortions);
  const steps = recipeSteps(recipe?.preparation ?? null);

  return (
    <>
      <div tabIndex={0} role="group" aria-label={card.name} className="recipe-choices -mx-1 mt-3 min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain rounded-2xl px-1 text-body focus-visible:-outline-offset-2">
        <BrandSurface className="rounded-2xl p-4 more-contrast:border more-contrast:border-input [&>.brand-cloud]:opacity-50">
          <p className="flex items-baseline justify-between gap-4">
            <span className="min-w-0">{portionHousehold ?? "1 porción"}</span>
            <span className="shrink-0 text-lg font-semibold tabular-nums">{kcalText(card)}</span>
          </p>
          {perPortion ? (
            <p className="mt-1 flex flex-wrap gap-x-4 text-subheadline tabular-nums text-foreground/80">
              {([["Proteínas", perPortion.protein], ["Carbohidratos", perPortion.carbs], ["Grasas", perPortion.fat]] as const).map(([label, grams]) => (
                <span key={label} className="whitespace-nowrap">{label} <span className="font-medium text-foreground">{formatMacroAmount(grams, "g")}</span></span>
              ))}
            </p>
          ) : null}
          {card.macrosIncomplete ? <p className="mt-1 text-subheadline text-warning">{T.macrosIncomplete}</p> : null}
        </BrandSurface>
        {card.photoUrl ? <RecipePhoto photoUrl={card.photoUrl} type={card.type} alt="" sizes="(max-width: 640px) 100vw, 576px" className="rounded-2xl" /> : null}
        {loadError ? <p role="alert" className="text-muted-foreground">{loadError}</p> : recipe ? (
          <div className="animate-fade-in space-y-5">
            {recipe.ingredients.length > 0 ? (
              <section>
                <h3 className="flex justify-between gap-4 text-subheadline text-muted-foreground">
                  {T.ingredientsTitle}
                  {yields ? <span>{yields}</span> : null}
                </h3>
                <ul className="mt-1">
                  {recipe.ingredients.map((ingredient, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-4 py-1">
                      <span className="min-w-0 [overflow-wrap:anywhere]">{ingredient.name}</span>
                      <span className="shrink-0 text-right text-subheadline tabular-nums text-muted-foreground">{formatIngredientAmount(ingredient)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {steps.length > 0 ? (
              <section>
                <h3 className="text-subheadline text-muted-foreground">{T.preparationTitle}</h3>
                <ol role="list" className="mt-2 space-y-3">
                  {steps.map((step, i) => (
                    <li key={i} className="grid grid-cols-[1.75rem_minmax(0,1fr)] items-baseline">
                      <span aria-hidden className="text-lg leading-none tabular-nums text-[var(--brand)]">{i + 1}</span>
                      <span className="text-pretty leading-6 [overflow-wrap:anywhere]">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            {recipe.tips?.trim() ? (
              <section>
                <h3 className="text-subheadline text-muted-foreground">{T.tipsTitle}</h3>
                <p className="mt-1 whitespace-pre-line leading-6 [overflow-wrap:anywhere]">{recipe.tips.trim()}</p>
              </section>
            ) : null}
          </div>
        ) : (
          <Skeleton aria-hidden className="h-24 w-full" />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 pt-3">
        <p role="alert" className="min-w-0 flex-1 text-subheadline text-destructive">{error}</p>
        <Button type="button" loading={pending} disabled={added} onClick={add} className="rounded-full px-4 max-md:h-11">
          {added ? T.added : pending ? "Agregando…" : count > 1 ? addButtonLabel(count) : `Agregar a ${meal.name}`}
        </Button>
      </div>
    </>
  );
}
