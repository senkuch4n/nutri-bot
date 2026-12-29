"use client";

import { useLayoutEffect, useRef, type ChangeEvent, type FormEvent, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { Minus, Plus } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import {
  RECIPE_MOMENTS,
  RECIPE_MOMENT_LABELS,
  RECIPE_TAGS,
  RECIPE_TAG_LABELS,
  RECIPE_TYPES,
  RECIPE_TYPE_LABELS,
  recipeMacroWarnings,
  stepYieldPortions,
  type RecipeMacroResult,
  type RecipeMomentKey,
  type RecipeTagKey,
  type RecipeTypeKey,
} from "@nutri-bot/core";
import type { RecipeCatalogFood } from "@nutri-bot/db/domain";
import { ChipGroup } from "@/components/recipes/chip-group";
import { cn } from "@/components/ui";
import { springs } from "@/lib/motion";
import { GrowingText } from "./growing-text";
import { IngredientLine } from "./ingredient-line";
import type { PickedIngredient } from "./ingredient-search";
import { parseNumber, type Row } from "./recipe-form";
import { StepButton, stepperClass } from "./recipe-stepper";
import { joinStep, splitStep, stepLines, writeStep, type StepsEdit } from "./steps-field";

// Las partes de una receta mientras se la crea. Ninguna sabe dónde está ni qué tiene al lado: el orden y el lugar son de
// recipe-composer.tsx, y los datos y la validación, de recipe-form.tsx.

const TYPES = RECIPE_TYPES.map((value) => ({ value, label: RECIPE_TYPE_LABELS[value] }));
const MOMENTS = RECIPE_MOMENTS.map((value) => ({ value, label: RECIPE_MOMENT_LABELS[value] }));
const TAGS = RECIPE_TAGS.map((value) => ({ value, label: RECIPE_TAG_LABELS[value] }));

/** El buscador del lado blanco: ahí se va desde cada cantidad. */
export const ADD = "recipe-add-ingredient";
/** El de la tarjeta, antes de que haya lado blanco. */
export const FIRST = "recipe-first-ingredient";
const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const softField = "recipe-field recipe-field-soft h-10 w-full rounded-full px-4 text-body placeholder:text-muted-foreground";
const labelClass = "mb-2 block text-callout text-muted-foreground";
export const titleClass = "text-title-3 font-medium";

export interface ComposerProps {
  name: string;
  setName: (v: string) => void;
  type: RecipeTypeKey | null;
  setType: (v: RecipeTypeKey | null) => void;
  moments: RecipeMomentKey[];
  setMoments: (v: RecipeMomentKey[]) => void;
  tags: RecipeTagKey[];
  setTags: (v: RecipeTagKey[]) => void;
  yieldText: string;
  setYieldText: (v: string) => void;
  portionHousehold: string;
  setPortionHousehold: (v: string) => void;
  portionGrams: string;
  setPortionGrams: (v: string) => void;
  preparation: string;
  setPreparation: (v: string) => void;
  tips: string;
  setTips: (v: string) => void;
  sourceName: string;
  setSourceName: (v: string) => void;
  credit: string;
  setCredit: (v: string) => void;
  photo: { url: string | null; error: string | null; onPick: (e: ChangeEvent<HTMLInputElement>) => void; onRemove: () => void };
  rows: Row[];
  catalog: ReadonlyMap<string, RecipeCatalogFood>;
  onAdd: (ingredient: PickedIngredient) => void;
  onUpdate: (rowKey: string, patch: Partial<Row>) => void;
  onMove: (index: number, dir: -1 | 1) => void;
  onRemove: (index: number) => void;
  onCreateFood: () => void;
  macros: RecipeMacroResult;
  errorFor: (field: string) => string | undefined;
  /** Lo que marcó el último intento de guardar. */
  issues: { target: string; message: string }[];
  /** Todo lo que todavía falta, sin haber intentado nada. */
  missing: { target: string; field: string; message: string }[];
  /** Lleva a un campo. Lo pone el armado, que sabe en qué parte está. */
  goToRef: RefObject<(id: string) => void>;
  /** Los alimentos todavía no llegaron. */
  waiting: boolean;
  /** Archivar o volver a publicar. null si todavía no se la guardó. */
  shelf: { label: string; onClick: () => void; busy: boolean } | null;
  /** La tabla del recetario del que se la importó, si vino de uno. */
  printed: ReactNode;
  formError: string | null;
  pending: boolean;
  onSubmit: (e: FormEvent) => void;
  onClose: () => void;
}
type Go = { goTo: (id: string) => void };

export function Problem({ id, message, className }: { id: string; message?: string; className?: string }) {
  if (!message) return null;
  return (
    <p id={id} className={cn("mt-1.5 text-footnote text-destructive", className)}>
      {message}
    </p>
  );
}

/** Los ingredientes, como en la receta abierta. */
export function Ingredients({ rows, catalog, errorFor, macros, onUpdate, onMove, onRemove, onCreateFood, goTo }: ComposerProps & Go) {
  // Los gramos que faltan se ven en su renglón, y lo que rinde, más abajo.
  const notes = recipeMacroWarnings({ ...macros, missingGrams: { ...macros.missingGrams, names: [] } }, 1);
  return (
    <section aria-label="Ingredientes" className="[container-type:inline-size]">
      <ol className="relative grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-5 [@container_(min-width:30rem)]:grid-cols-2">
        <AnimatePresence initial={false} mode="popLayout">
          {rows.map((row, index) => (
            <IngredientLine
              key={row.key}
              row={row}
              index={index}
              count={rows.length}
              food={row.foodId ? (catalog.get(row.foodId) ?? null) : null}
              error={errorFor(`ingredient:${row.key}`)}
              onChange={(patch) => onUpdate(row.key, patch)}
              onMove={(dir) => onMove(index, dir)}
              onRemove={() => onRemove(index)}
              onDone={() => goTo(ADD)}
              onCreateFood={onCreateFood}
            />
          ))}
        </AnimatePresence>
      </ol>
      {notes.length > 0 ? (
        <m.p layout="position" className="mt-5 text-pretty text-callout text-muted-foreground">
          {notes.join(". ")}.
        </m.p>
      ) : null}
    </section>
  );
}

/** Cuánto rinde, con la misma píldora de la receta abierta. Acá el número también se escribe: hay recetas que rinden 2,5. */
export function Portions(p: ComposerProps) {
  const value = parseNumber(p.yieldText);
  const portions = typeof value === "number" ? value : null;
  const step = (dir: 1 | -1) => p.setYieldText(String(stepYieldPortions(portions ?? 0, dir, null)).replace(".", ","));
  const error = p.errorFor("yieldPortions");
  const atMin = portions === null || portions <= 1;
  const atMax = portions !== null && portions >= 100;
  const empty = p.yieldText === "";
  return (
    <m.section layout="position" transition={springs.standard} aria-labelledby="recipe-yield-title" className="mt-7">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h3 id="recipe-yield-title" className={titleClass}>
          Rinde
        </h3>
        <div role="group" aria-labelledby="recipe-yield-title" className={cn(stepperClass, "recipe-stepper")} data-invalid={Boolean(error) || undefined}>
          <StepButton label="Una porción menos" atLimit={atMin} onClick={() => (atMin ? undefined : step(-1))}>
            <Minus aria-hidden />
          </StepButton>
          <label className="flex min-w-[5.25rem] cursor-text items-baseline justify-center gap-1 text-callout">
            <input
              id="recipe-yield"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label="Cuántas porciones rinde"
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? "recipe-yield-error" : undefined}
              placeholder="¿Cuántas porciones?"
              value={p.yieldText}
              onChange={(e) => p.setYieldText(e.target.value)}
              className={cn("bg-transparent tabular-nums outline-none placeholder:text-foreground", empty ? "text-center" : "text-right")}
              style={{ width: empty ? "9.25rem" : `${p.yieldText.length + 0.5}ch`, fontSize: "inherit" }}
            />
            {empty ? null : portions === 1 ? "porción" : "porciones"}
          </label>
          <StepButton label="Una porción más" atLimit={atMax} onClick={() => (atMax ? undefined : step(1))}>
            <Plus aria-hidden />
          </StepButton>
        </div>
        {p.macros.perPortion && p.macros.perPortion.fiber > 0 ? (
          <span className="text-callout text-muted-foreground">{upTo1.format(p.macros.perPortion.fiber)} g de fibra por porción</span>
        ) : null}
      </div>
      <Problem id="recipe-yield-error" message={error} />
    </m.section>
  );
}

export function Preparation(p: ComposerProps) {
  return (
    <section aria-label="Preparación">
      <Steps value={p.preparation} onChange={p.setPreparation} />
      <label htmlFor="recipe-tips" className="mt-7 block text-title-3 font-medium">
        Tips y conservación
      </label>
      <GrowingText
        id="recipe-tips"
        value={p.tips}
        onChange={(e) => p.setTips(e.target.value)}
        placeholder={p.tags.includes("MEAL_PREP") ? "Cuánto dura en el freezer, cómo se descongela…" : "Cómo se guarda, con qué va bien…"}
        className="-mx-3 mt-1 rounded-2xl px-3 py-1.5 text-body-lg"
      />
    </section>
  );
}

/** De cuánto es cada porción, dicho en una frase. */
export function Portion(p: ComposerProps) {
  const error = p.errorFor("portionHousehold");
  const gramsError = p.errorFor("portionGrams");
  const guess = p.macros.estimatedPortionGrams;
  return (
    <section aria-label="Cada porción">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label htmlFor="recipe-portion" className={titleClass}>
          Cada porción es
        </label>
        <input
          id="recipe-portion"
          type="text"
          autoComplete="off"
          maxLength={80}
          placeholder="1 plato, 5 albóndigas…"
          value={p.portionHousehold}
          onChange={(e) => p.setPortionHousehold(e.target.value)}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? "recipe-portion-error" : undefined}
          className={cn(softField, "min-w-52 flex-1")}
        />
      </div>
      <Problem id="recipe-portion-error" message={error} />
      <div className="mt-2 flex items-center gap-2 text-callout text-muted-foreground">
        <label htmlFor="recipe-portion-grams">y pesa</label>
        <input
          id="recipe-portion-grams"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-label="Peso de cada porción, en gramos (opcional)"
          placeholder={guess ? `≈ ${guess}` : undefined}
          value={p.portionGrams}
          onChange={(e) => p.setPortionGrams(e.target.value)}
          aria-invalid={Boolean(gramsError) || undefined}
          aria-describedby={gramsError ? "recipe-portion-grams-error" : undefined}
          className="recipe-field recipe-field-soft h-8 w-20 rounded-full px-3 text-center text-callout tabular-nums text-foreground placeholder:text-muted-foreground"
        />
        g, si lo sabés
      </div>
      <Problem id="recipe-portion-grams-error" message={gramsError} />
    </section>
  );
}

/** La preparación, un paso por renglón y con su número: Enter empieza el siguiente. */
function Steps({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const lines = stepLines(value);
  const last = lines.length - 1;
  const list = useRef<HTMLOListElement>(null);
  const caret = useRef<StepsEdit | null>(null);
  useLayoutEffect(() => {
    const at = caret.current;
    if (!at) return;
    caret.current = null;
    const field = list.current?.querySelectorAll("textarea")[at.step];
    field?.focus();
    field?.setSelectionRange(at.caret, at.caret);
  });
  const edit = (next: StepsEdit | null) => {
    if (!next) return;
    caret.current = next;
    onChange(next.text);
  };
  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>, i: number) {
    const { selectionStart: from, selectionEnd: to } = e.currentTarget;
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Un paso vacío no abre otro.
      if (lines[i]!.trim()) edit(splitStep(value, i, from, to));
    } else if (e.key === "Backspace" && i > 0 && from === 0 && to === 0) {
      e.preventDefault();
      edit(joinStep(value, i));
    }
  }
  return (
    <>
      <ol ref={list} className="space-y-2">
        {lines.map((line, i) => (
          <li key={i} className={cn("grid grid-cols-[2.75rem_minmax(0,1fr)] items-baseline", i > 0 && "recipe-step")}>
            <span
              aria-hidden
              className={cn(
                "text-[2rem] leading-none tracking-[-0.04em] tabular-nums text-[var(--brand)] transition-opacity duration-hover",
                !line.trim() && "opacity-70",
              )}
            >
              {i + 1}
            </span>
            <GrowingText
              id={i === 0 ? "recipe-preparation" : undefined}
              aria-label={`Paso ${i + 1}`}
              value={line}
              placeholder={i === 0 ? "El primer paso" : "El paso que sigue"}
              onChange={(e) => onChange(writeStep(value, i, e.target.value))}
              onKeyDown={(e) => onKeyDown(e, i)}
              className="-ml-3 rounded-2xl px-3 py-1.5 text-body-lg"
            />
          </li>
        ))}
      </ol>
      {lines[last]!.trim() ? (
        <button type="button" onClick={() => edit(splitStep(value, last, lines[last]!.length, lines[last]!.length))} className="recipe-link ml-[2.75rem] mt-1">
          Sumar un paso
        </button>
      ) : null}
    </>
  );
}

/** Para encontrarla después: qué es y cuándo se come. */
export function Kind(p: ComposerProps) {
  const typeError = p.errorFor("type");
  const momentsError = p.errorFor("moments");
  return (
    <section aria-label="Clasificación" className="recipe-picks mt-5 space-y-4">
      <div>
        <ChipGroup
          id="recipe-type"
          type="single"
          label="Qué es"
          labelPosition="top"
          options={TYPES}
          value={p.type}
          onChange={(v) => p.setType(v as RecipeTypeKey | null)}
          invalid={Boolean(typeError)}
          describedBy={typeError ? "recipe-type-error" : undefined}
        />
        <Problem id="recipe-type-error" message={typeError} />
      </div>
      <div>
        <ChipGroup
          id="recipe-moments"
          type="multiple"
          label="Cuándo se come"
          labelPosition="top"
          options={MOMENTS}
          value={p.moments}
          onChange={(v) => p.setMoments(v as RecipeMomentKey[])}
          invalid={Boolean(momentsError)}
          describedBy={momentsError ? "recipe-moments-error" : undefined}
        />
        <Problem id="recipe-moments-error" message={momentsError} />
      </div>
      <ChipGroup type="multiple" label="Además es" labelPosition="top" options={TAGS} value={p.tags} onChange={(v) => p.setTags(v as RecipeTagKey[])} />
    </section>
  );
}

/** Lo que casi nunca hace falta. */
export function Extras(p: ComposerProps) {
  return (
    <section aria-label="Fuente" className="mt-4 flex flex-wrap gap-x-4 gap-y-4 [&>div]:min-w-52 [&>div]:flex-1">
      <div>
        <label htmlFor="recipe-source" className={labelClass}>
          Fuente, la ve el paciente
        </label>
        <input
          id="recipe-source"
          type="text"
          autoComplete="off"
          maxLength={300}
          placeholder="Un libro o una web"
          value={p.sourceName}
          onChange={(e) => p.setSourceName(e.target.value)}
          className={softField}
        />
      </div>
      {p.photo.url ? (
        <div>
          <span className="flex justify-between gap-2">
            <label htmlFor="recipe-credit" className={labelClass}>
              Crédito de la foto
            </label>
            <button type="button" onClick={p.photo.onRemove} className="recipe-link hidden self-start [[data-sheet]_&]:block">
              Quitar la foto
            </button>
          </span>
          <input
            id="recipe-credit"
            type="text"
            autoComplete="off"
            maxLength={200}
            value={p.credit}
            onChange={(e) => p.setCredit(e.target.value)}
            placeholder="Si no es tuya"
            className={softField}
          />
        </div>
      ) : null}
    </section>
  );
}
