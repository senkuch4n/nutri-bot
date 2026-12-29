"use client";

import { useId, useState, type CSSProperties } from "react";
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
export function PortionField({ portion, label, className, fieldClassName }: { portion: Portion; label: string; className?: string; fieldClassName?: string }) {
  const id = useId();
  return (
    <div className={cn("flex items-center gap-2 text-callout text-foreground/75", className)}>
      <label htmlFor={id}>{label}</label>
      <span
        className={cn(
          "flex min-h-9 cursor-text items-center gap-1 rounded-full bg-white/70 px-3.5 font-medium tabular-nums text-foreground transition-colors duration-200 focus-within:bg-white focus-within:outline focus-within:outline-2 focus-within:outline-ring hover:bg-white more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
          fieldClassName,
        )}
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

export function PortionSlider({ portion, className }: { portion: Portion; className?: string }) {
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
      className={cn(
        "portion-range mt-2 block w-full rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring",
        className,
      )}
      style={{ "--fill": `${portion.fill * 100}%` } as CSSProperties}
    />
  );
}
