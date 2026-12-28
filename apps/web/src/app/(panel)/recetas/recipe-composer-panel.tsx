"use client";

import { ImagePlus, X } from "lucide-react";
import { m, useTransform } from "motion/react";
import { readEnergy, readFoodName, type Macros } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { cn } from "@/components/ui";
import { GrowingText } from "./growing-text";
import { INSET } from "./recipe-composer-frame";
import { Problem, type ComposerProps } from "./recipe-composer-parts";
import type { ComposerStage } from "./recipe-composer-stage";
import { PanelNumber, whole } from "./panel-number";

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

/** Siempre entra completo en el mismo alto: en dos renglones y, si es muy largo, en más con letra más chica. */
export function nameSize(length: number): string {
  if (length <= 44) return "text-[8.8cqi] leading-[1.14]";
  if (length <= 80) return "text-[6cqi] leading-[1.12]";
  return "text-[4.6cqi] leading-[1.1]";
}

/** Todavía no hay nada que contar. */
const NOTHING: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const MACROS = [
  { key: "protein", label: "Proteínas", short: "Proteínas" },
  { key: "carbs", label: "Carbohidratos", short: "Carbos" },
  { key: "fat", label: "Grasas", short: "Grasas" },
] as const;

/** La tarjeta de la receta abierta (recipe-reader.tsx), viva: el nombre arriba, la foto fundida en la nube y lo que aporta una porción. */
export function LivePanel({ stage, awake, low, ...p }: ComposerProps & { stage: ComposerStage; awake: boolean; low: boolean }) {
  const live = liveFacts(p);
  const macros = awake ? live.macros : NOTHING;
  const { percent, main } = readEnergy({ ...macros, alcohol: 0 });
  const { ih, ft, pad, on } = stage.pose;
  return (
    <BrandSurface swell={1.18} className="recipe-panel !absolute inset-0">
      <m.div
        inert={!awake}
        data-low={low || undefined}
        style={{ opacity: useTransform(on, inside), height: useTransform(ih, (v) => Math.max(0, v - INSET * 2)), paddingTop: ft, paddingInline: pad, paddingBottom: pad }}
        className={cn("recipe-live", !awake && "[&>*]:opacity-0")}
      >
        <div className="recipe-live-photo">
          {p.photo.url ? (
            <>
              {/* La vista previa es un archivo del navegador: no pasa por next/image. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={p.photo.url} src={p.photo.url} alt="" onError={(e) => (e.currentTarget.hidden = true)} />
              <button type="button" aria-label="Quitar la foto" title="Quitar la foto" onClick={p.photo.onRemove} className={cn(glassButton, "bg-white/85 hover:bg-white")}>
                <X aria-hidden />
              </button>
            </>
          ) : null}
          <PhotoError {...p} />
        </div>
        <div className="food-total">
          <p>
            <strong className={cn(macros.kcal >= 999.5 && "food-kcal-long", live.guess && "text-foreground/75")}>
              <PanelNumber value={macros.kcal} format={whole} />
            </strong>{" "}
            <span>{live.caption}</span>
          </p>
        </div>
        <div className="food-made">
          <dl>
            {MACROS.map(({ key, label }) => (
              <div key={key} data-main={main.includes(key) ? "" : undefined}>
                <dt>{label}</dt> <dd>{percent[key]} %</dd>{" "}
                <dd>
                  <PanelNumber value={macros[key]} format={upTo1} /> <small>g</small>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </m.div>
    </BrandSurface>
  );
}

/** Lo mismo en una tira, para el celular: las kcal y los gramos debajo del nombre. */
export function LiveStrip({ stage, awake, ...p }: ComposerProps & { stage: ComposerStage; awake: boolean }) {
  const { macros, caption, guess } = liveFacts(p);
  const { ft, pad } = stage.pose;
  const shown = awake ? macros : NOTHING;
  return (
    <BrandSurface swell={1.18} className="recipe-panel !absolute inset-0">
      <m.div
        inert={!awake}
        style={{ top: ft, left: pad, right: pad }}
        className={cn("absolute flex h-[3.75rem] items-end justify-between gap-3 transition-opacity duration-fade", !awake && "opacity-0")}
      >
        <p className="min-w-0 text-callout text-foreground/75">
          <span className={cn("block text-title-1 font-medium tabular-nums transition-colors duration-hover", guess ? "text-foreground/75" : "text-foreground")}>
            <PanelNumber value={shown.kcal} format={whole} />
          </span>
          {caption}
        </p>
        <dl className="flex shrink-0 gap-3 text-right">
          {MACROS.map(({ key, short }) => (
            <div key={key} className="flex flex-col-reverse">
              <dt className="text-footnote text-foreground/75">{short}</dt>
              <dd className="font-medium tabular-nums">
                <PanelNumber value={shown[key]} format={whole} /> g
              </dd>
            </div>
          ))}
        </dl>
      </m.div>
    </BrandSurface>
  );
}
