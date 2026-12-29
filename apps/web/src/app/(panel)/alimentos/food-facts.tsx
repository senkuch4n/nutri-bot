"use client";

import {
  atwaterBreakdown,
  energySource,
  kcalDiffersFromAtwater,
  type AtwaterPartKey,
} from "@nutri-bot/core";
import { AnimatedNumber } from "@/components/animated-number";
import { BrandSurface } from "@/components/brand-surface";
import { RollingText } from "@/components/rolling-text";
import { cn } from "@/components/ui";
import { PortionField, PortionSlider, usePortion } from "./portion-control";

const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const upTo2 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

/** Un solo tono, de oscuro a claro; el alcohol, que casi nunca está, en gris. */
export const COLORS: Record<AtwaterPartKey, string> = {
  protein: "oklch(0.42 calc(0.1 * var(--brand-chroma)) var(--brand-hue))",
  carbs: "oklch(0.68 calc(0.11 * var(--brand-glow)) var(--brand-hue))",
  fat: "oklch(0.86 calc(0.065 * var(--brand-glow)) var(--brand-hue))",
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

/** Energía de una porción, de dónde sale y la cuenta de Atwater, nutriente por nutriente. */
export function FoodFacts({
  food,
  kcalPublished = null,
}: {
  food: FoodFactsData;
  kcalPublished?: number | null;
}) {
  const portion = usePortion();
  const { grams, fill } = portion;
  const scale = grams / 100;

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
          <PortionField portion={portion} label="en una porción de" className="mt-2" />
        </div>
        <PortionSlider portion={portion} />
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
