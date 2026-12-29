"use client";

import { useId, useState, type CSSProperties } from "react";
import {
  atwaterBreakdown,
  energySource,
  kcalDiffersFromAtwater,
  parsePortionGrams,
  type AtwaterPartKey,
} from "@nutri-bot/core";
import { AnimatedNumber } from "@/components/animated-number";
import { BrandSurface } from "@/components/brand-surface";
import { RollingText } from "@/components/rolling-text";
import { cn } from "@/components/ui";

const MIN = 5;
const MAX = 500;
const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const upTo2 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

/** Un solo tono, de oscuro a claro; el alcohol, que casi nunca está, en gris. */
const COLORS: Record<AtwaterPartKey, string> = {
  protein: "oklch(0.42 0.1 var(--brand-hue))",
  carbs: "oklch(0.68 0.11 var(--brand-hue))",
  fat: "oklch(0.86 0.065 var(--brand-hue))",
  alcohol: "oklch(0.74 0.005 286)",
};

export interface FoodFactsData {
  id: string;
  kcalPer100: number;
  proteinPer100: number;
  carbsPer100: number;
  fatPer100: number;
  alcoholPer100: number | null;
  /** null = la tabla no lo informa, distinto de 0. */
  fiberPer100: number | null;
  sodiumMgPer100: number | null;
}

/** Energía de una porción, de dónde sale y sus nutrientes. La porción se conserva al pasar de un alimento a otro. */
export function FoodFacts({
  food,
  kcalPublished = null,
  breakdown = false,
}: {
  food: FoodFactsData;
  kcalPublished?: number | null;
  /** En la ficha: la cuenta de Atwater, nutriente por nutriente. */
  breakdown?: boolean;
}) {
  const [portion, setPortion] = useState("100");
  const portionId = useId();
  const grams = parsePortionGrams(portion);
  const scale = grams / 100;
  const slider = Math.min(MAX, Math.max(MIN, grams));
  const fill = (slider - MIN) / (MAX - MIN);

  const macros = {
    protein: food.proteinPer100,
    carbs: food.carbsPer100,
    fat: food.fatPer100,
    alcohol: food.alcoholPer100,
  };
  const { shares, main } = energySource(macros);
  const parts = atwaterBreakdown(macros, grams);

  return (
    <div>
      {/* La porción y lo que cambia, juntos: al arrastrar se ve el número moverse, y la nube crece con la cantidad. */}
      <BrandSurface swell={1 + fill * 0.5} className="rounded-[1.5rem] px-6 pb-2 pt-5">
        <div>
          <p className="text-[3.25rem] font-medium leading-none tracking-tight tabular-nums">
            <AnimatedNumber value={food.kcalPer100 * scale} of={food.id} />
            <span className="ml-2 text-title-3 font-normal tracking-normal text-foreground/75">kcal</span>
          </p>
          <div className="mt-2 flex items-center gap-2 text-callout text-foreground/75">
            <label htmlFor={portionId}>en una porción de</label>
            <span className="flex min-h-9 cursor-text items-center gap-1 rounded-full bg-white/70 px-3.5 font-medium tabular-nums text-foreground transition-colors duration-200 focus-within:bg-white focus-within:outline focus-within:outline-2 focus-within:outline-ring hover:bg-white more-contrast:outline more-contrast:outline-1 more-contrast:outline-input">
              <input
                id={portionId}
                inputMode="decimal"
                autoComplete="off"
                value={portion}
                onChange={(e) => setPortion(e.target.value)}
                onFocus={(e) => e.target.select()}
                onBlur={() => {
                  if (grams === 0) setPortion("100");
                }}
                style={{ width: `${Math.min(6, Math.max(2, portion.length)) + 0.25}ch` }}
                className="bg-transparent text-right outline-none"
              />
              <span aria-hidden>g</span>
            </span>
          </div>
        </div>
        <input
          type="range"
          min={MIN}
          max={MAX}
          step={5}
          value={slider}
          onChange={(e) => setPortion(e.target.value)}
          aria-label="Porción en gramos"
          aria-valuetext={`${upTo2.format(grams)} gramos`}
          className="portion-range mt-2 block w-full rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
          style={{ "--fill": `${fill * 100}%` } as CSSProperties}
        />
      </BrandSurface>

      <p className="mt-6 text-callout">
        {main ? (
          <>
            <AnimatedNumber value={main.percent} of={food.id} digits={0} /> % de la energía viene de{" "}
            <RollingText text={main.label} />
          </>
        ) : (
          "No aporta energía"
        )}
      </p>

      <div aria-hidden className="mt-3 flex h-3 overflow-hidden rounded-full bg-black/[0.06]">
        {(Object.keys(COLORS) as AtwaterPartKey[]).map((key) => (
          <span
            key={key}
            className="h-full transition-[width] duration-500 ease-out-soft motion-reduce:transition-none"
            style={{ width: `${shares.find((s) => s.key === key)?.percent ?? 0}%`, background: COLORS[key] }}
          />
        ))}
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-3">
        <Macro label="Proteínas" color={COLORS.protein} value={food.proteinPer100 * scale} of={food.id} />
        <Macro label="Carbohidratos" short="Carbos" color={COLORS.carbs} value={food.carbsPer100 * scale} of={food.id} />
        <Macro label="Grasas" color={COLORS.fat} value={food.fatPer100 * scale} of={food.id} />
      </dl>

      {breakdown ? (
        <div className="mt-6">
          <h3 className="text-callout font-medium">Cómo se calcula</h3>
          <dl className="mt-1 divide-y divide-black/[0.06] text-callout tabular-nums">
            {parts.parts.map((p) => (
              <div key={p.key} className="flex items-baseline justify-between gap-4 py-2.5">
                <dt>{p.label}</dt>
                <dd className="text-right">
                  <span className="text-muted-foreground">
                    {upTo2.format(p.grams)} g × {p.factor} ={" "}
                  </span>
                  {upTo1.format(p.kcal)} kcal
                </dd>
              </div>
            ))}
            <div className="flex items-baseline justify-between gap-4 py-2.5 font-medium">
              <dt>Total</dt>
              <dd>{upTo1.format(parts.totalKcal)} kcal</dd>
            </div>
          </dl>
          {kcalDiffersFromAtwater(food.kcalPer100, macros) ? (
            <p className="mt-2 text-footnote text-muted-foreground">
              El desglose suma {upTo1.format(parts.totalKcal)} kcal; el alimento tiene cargadas{" "}
              {upTo1.format(food.kcalPer100 * scale)}.
            </p>
          ) : null}
          {kcalPublished !== null ? (
            <p className="mt-2 text-footnote text-muted-foreground">
              La tabla publica {upTo1.format(kcalPublished)} kcal cada 100 g.
            </p>
          ) : null}
        </div>
      ) : (
        <dl className="mt-4 divide-y divide-black/[0.06] text-callout tabular-nums">
          <Extra label="Fibra" per100={food.fiberPer100} scale={scale} unit="g" of={food.id} />
          <Extra label="Sodio" per100={food.sodiumMgPer100} scale={scale} unit="mg" of={food.id} />
        </dl>
      )}
    </div>
  );
}

function Macro({ label, short, color, value, of }: { label: string; short?: string; color: string; value: number; of: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-footnote text-muted-foreground">
        <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
        <span className={cn(short && "hidden xl:inline")}>{label}</span>
        {short ? <span className="xl:hidden">{short}</span> : null}
      </dt>
      <dd className="mt-0.5 whitespace-nowrap text-title-3 font-medium tabular-nums">
        <AnimatedNumber value={value} of={of} /> g
      </dd>
    </div>
  );
}

function Extra({ label, per100, scale, unit, of }: { label: string; per100: number | null; scale: number; unit: "g" | "mg"; of: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>
        {per100 === null ? (
          <span className="text-muted-foreground">Sin dato</span>
        ) : (
          <>
            <AnimatedNumber value={per100 * scale} of={of} digits={unit === "mg" ? 0 : 1} /> {unit}
          </>
        )}
      </dd>
    </div>
  );
}
