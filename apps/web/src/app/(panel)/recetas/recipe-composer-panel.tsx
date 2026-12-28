"use client";

import { ImagePlus, X } from "lucide-react";
import { m, useTransform } from "motion/react";
import { readFoodName, type Macros } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { cn } from "@/components/ui";
import { BARS, shareText } from "./bar-selection";
import { energyShares } from "./energy-bars";
import { GrowingText } from "./growing-text";
import { INSET } from "./recipe-composer-frame";
import { Problem, type ComposerProps } from "./recipe-composer-parts";
import type { ComposerStage } from "./recipe-composer-stage";
import { NOTHING, PanelNumber, RecipeMark, RecipePanel, nameSize, whole } from "./recipe-panel";

// La receta mientras se la crea: el nombre, la foto y los macros en vivo. Dónde va cada cosa lo dice recipe-composer.tsx.

const PHOTO = "recipe-photo";

/** Un botón sobre el verde. */
export const glassButton =
  "press relative grid size-9 place-items-center rounded-full bg-white/60 bg-cover bg-center touch-target hover:bg-white/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand)] more-contrast:bg-white [&_svg]:size-[1.125rem]";

/** Lo que solo entra con la tarjeta grande: al volver al botón se va fundiendo antes de que no entre. */
export const inside = (on: number) => Math.min(1, Math.max(0, (on - 0.4) / 0.45));

interface LiveFacts {
  macros: Macros;
  caption: string;
  /** Es del alimento, no de la receta: todavía no hay gramos. */
  guess: boolean;
}

/** Lo que ya se puede contar: una porción; si no se sabe cuánto rinde, la receta entera; y antes de los gramos, el último alimento. */
export function liveFacts({ macros, rows, catalog }: Pick<ComposerProps, "macros" | "rows" | "catalog">): LiveFacts {
  if (macros.perPortion && macros.total.kcal > 0) return { macros: macros.perPortion, caption: "kcal por porción", guess: false };
  if (macros.total.kcal > 0) return { macros: macros.total, caption: "kcal en toda la receta", guess: false };
  const food = [...rows].reverse().flatMap((r) => (!r.noQuantity && r.foodId ? (catalog.get(r.foodId) ?? []) : []))[0];
  if (!food) return { macros: NOTHING, caption: "kcal por ahora", guess: true };
  const name = readFoodName(food.name).main;
  return {
    macros: { kcal: food.kcalPer100, protein: food.proteinPer100, carbs: food.carbsPer100, fat: food.fatPer100, fiber: food.fiberPer100 },
    caption: name.length <= 24 ? `kcal en 100 g de ${name.charAt(0).toLocaleLowerCase("es")}${name.slice(1)}` : "kcal en 100 g",
    guess: true,
  };
}

/** El nombre, escrito donde va a quedar y con su letra. */
export function RecipeName({ onEnter, ...p }: ComposerProps & { onEnter: () => void }) {
  const error = p.errorFor("name");
  return (
    <>
      <GrowingText
        id="recipe-name"
        aria-label="Nombre de la receta"
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={error ? "recipe-name-error" : undefined}
        value={p.name}
        maxLength={120}
        autoComplete="off"
        enterKeyHint="next"
        placeholder="¿Cómo se llama?"
        onChange={(e) => p.setName(e.target.value.replace(/\s*\n\s*/g, " "))}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          onEnter();
        }}
        className={cn("recipe-field-title font-medium tracking-[-0.022em]", nameSize(p.name.length))}
      />
      {/* Sobre el verde, el rojo necesita un fondo claro para leerse. */}
      <Problem id="recipe-name-error" message={error} className="-ml-2 mt-1.5 w-fit rounded-lg bg-white/90 px-2 py-0.5 text-callout" />
    </>
  );
}

/** El archivo de la foto: va una sola vez en el formulario, y lo abre `PhotoButton`. */
export function PhotoFile({ photo }: ComposerProps) {
  return (
    <>
      <input
        id={PHOTO}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        onChange={photo.onPick}
        aria-label="Foto de la receta"
        aria-describedby="recipe-photo-help"
      />
      <p id="recipe-photo-help" className="sr-only">
        JPG, PNG o WebP, hasta 5 MB.
      </p>
    </>
  );
}

/** Con `thumb`, el botón muestra la foto: es el único lugar donde se la ve. */
export function PhotoButton({ thumb, ...p }: ComposerProps & { thumb: boolean }) {
  const label = p.photo.url ? "Cambiar la foto" : "Agregar foto";
  const shown = thumb && p.photo.url;
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => document.getElementById(PHOTO)?.click()}
      aria-describedby="recipe-photo-help"
      className={glassButton}
      style={shown ? { backgroundImage: `url("${p.photo.url}")` } : undefined}
    >
      {shown ? null : <ImagePlus strokeWidth={1.75} aria-hidden />}
    </button>
  );
}

export function PhotoError({ photo }: ComposerProps) {
  if (!photo.error) return null;
  return (
    <p role="alert" className="rounded-2xl bg-white/90 px-4 py-2.5 text-callout text-destructive">
      {photo.error}
    </p>
  );
}

/** El panel verde de la receta abierta, vivo. El número y las barras aparecen cuando el lado blanco ya está en su lugar. */
export function LivePanel({ stage, awake, low, ...p }: ComposerProps & { stage: ComposerStage; awake: boolean; low: boolean }) {
  const live = liveFacts(p);
  const { ih, ft, pad, on } = stage.pose;
  return (
    <RecipePanel
      recipe={{ id: "nueva", name: p.name, perPortion: awake ? live.macros : NOTHING, photoUrl: p.photo.url, photoId: null }}
      label={null}
      open
      className="!absolute inset-0 rounded-none"
      compose={{
        height: useTransform(ih, (v) => Math.max(0, v - INSET * 2)),
        top: ft,
        pad,
        low,
        shown: useTransform(on, inside),
        awake,
        guess: live.guess,
        caption: live.caption,
        onPhoto: (
          <div className="absolute inset-x-2 top-2 flex flex-col items-end gap-2">
            {p.photo.url ? (
              <button type="button" aria-label="Quitar la foto" onClick={p.photo.onRemove} className={cn(glassButton, "bg-white/85 hover:bg-white")}>
                <X aria-hidden />
              </button>
            ) : null}
            {awake ? <PhotoError {...p} /> : null}
          </div>
        ),
      }}
    />
  );
}

/** Lo mismo en una tira, para el celular: las kcal y las barras chicas debajo del nombre. */
export function LiveStrip({ stage, awake, ...p }: ComposerProps & { stage: ComposerStage; awake: boolean }) {
  const { macros, caption, guess } = liveFacts(p);
  const { ft, pad } = stage.pose;
  const shown = awake ? macros : NOTHING;
  return (
    <BrandSurface swell={1.18} className="recipe-panel !absolute inset-0">
      <m.div
        inert={!awake}
        style={{ top: ft, left: pad, right: pad }}
        className={cn("absolute flex h-[3.75rem] items-end justify-between gap-4 transition-opacity duration-fade", !awake && "opacity-0")}
      >
        <p className="min-w-0 text-callout text-foreground/75">
          <span className={cn("block text-title-1 font-medium tabular-nums transition-colors duration-hover", guess ? "text-foreground/75" : "text-foreground")}>
            <PanelNumber value={shown.kcal} format={whole} />
          </span>
          {caption}
          <span className="sr-only"> {BARS.map((bar) => shareText(bar, macros[bar], energyShares(macros)[bar])).join(". ")}</span>
        </p>
        <RecipeMark
          recipe={{ photoUrl: p.photo.url, perPortion: shown }}
          size="card"
          className="h-[3.75rem] w-[6.5rem] [&_.recipe-mark]:[transition:height_400ms_var(--ease-out)]"
        />
      </m.div>
    </BrandSurface>
  );
}
