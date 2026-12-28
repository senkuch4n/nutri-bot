"use client";

import { useId, useState, type CSSProperties } from "react";
import { Minus, Plus } from "lucide-react";
import { parsePortionGrams } from "@nutri-bot/core";
import { cn } from "@/components/ui";

const MIN = 5;
const MAX = 500;
const upTo2 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

export interface Portion {
  text: string;
  /** 0 mientras lo escrito no es una cantidad. */
  grams: number;
  /** De 0 a 1, dónde está en la barra. */
  fill: number;
  set: (text: string) => void;
}

export function usePortion(initial = "100"): Portion {
  const [text, set] = useState(initial);
  const grams = parsePortionGrams(text);
  return { text, grams, fill: (onSlider(grams) - MIN) / (MAX - MIN), set };
}
const onSlider = (grams: number) => Math.min(MAX, Math.max(MIN, grams));

/** "en una porción de [100 g]": los gramos se escriben. */
export function PortionField({ portion, label, className }: { portion: Portion; label: string; className?: string }) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-2 text-callout text-foreground/75", className)}>
      <label htmlFor={id}>{label}</label>
      <span
        className="flex min-h-9 cursor-text items-center gap-1 rounded-full bg-white/70 px-3.5 font-medium tabular-nums text-foreground transition-colors duration-200 focus-within:bg-white focus-within:outline focus-within:outline-2 focus-within:outline-ring hover:bg-white more-contrast:outline more-contrast:outline-1 more-contrast:outline-input"
      >
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={portion.text}
          onChange={(e) => portion.set(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={() => {
            if (portion.grams === 0) portion.set("100");
          }}
          style={{ width: `${Math.min(6, Math.max(2, portion.text.length)) + 0.25}ch` }}
          className="bg-transparent text-right outline-none"
        />
        <span aria-hidden>g</span>
      </span>
    </div>
  );
}

export function PortionSlider({ portion }: { portion: Portion }) {
  return (
    <input
      type="range"
      min={MIN}
      max={MAX}
      step={5}
      value={onSlider(portion.grams)}
      onChange={(e) => portion.set(e.target.value)}
      aria-label="Porción en gramos"
      aria-valuetext={`${upTo2.format(portion.grams)} gramos`}
      className="portion-range mt-2 block w-full rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      style={{ "--fill": `${portion.fill * 100}%` } as CSSProperties}
    />
  );
}

const STEP = 10;
const MOST = 999;

/** La porción con menos y más, de a 10 g. También se escribe. */
export function PortionStepper({ portion }: { portion: Portion }) {
  const { text, grams, set } = portion;
  const button =
    "press-sm relative grid size-9 place-items-center rounded-full after:absolute after:-inset-1 hover:bg-overlay-hover pressed:bg-overlay-pressed focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-40 [&_svg]:size-4";
  return (
    <div role="group" aria-label="Porción" className="flex items-center rounded-full bg-white/85 p-0.5 more-contrast:outline more-contrast:outline-1 more-contrast:outline-input">
      <button type="button" aria-label={`Menos ${STEP} gramos`} disabled={grams <= 1} onClick={() => set(String(Math.max(1, grams - STEP)).replace(".", ","))} className={button}>
        <Minus aria-hidden />
      </button>
      <label className="flex min-h-9 cursor-text items-center gap-1 rounded-full px-1 font-semibold tabular-nums focus-within:outline focus-within:outline-2 focus-within:outline-ring">
        <input
          aria-label="Porción en gramos"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(e) => set(parsePortionGrams(e.target.value) > MOST ? String(MOST) : e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={() => {
            if (grams === 0) set("100");
          }}
          style={{ width: `${Math.min(6, Math.max(3, text.length)) + 0.25}ch` }}
          className="bg-transparent text-right outline-none max-md:text-base"
        />
        <span aria-hidden className="font-normal">g</span>
      </label>
      <button type="button" aria-label={`Más ${STEP} gramos`} disabled={grams >= MOST} onClick={() => set(String(Math.min(MOST, grams + STEP)).replace(".", ","))} className={button}>
        <Plus aria-hidden />
      </button>
    </div>
  );
}
