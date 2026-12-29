import type { ReactNode } from "react";
import type { AtwaterPartKey, EnergyProfile } from "@nutri-bot/core";
import { cn } from "@/components/ui";
import { COLORS } from "./food-facts";

const PARTS: readonly { key: AtwaterPartKey; label: string; short?: string }[] = [
  { key: "protein", label: "Proteínas" },
  { key: "carbs", label: "Carbohidratos", short: "Carbos" },
  { key: "fat", label: "Grasas" },
  { key: "alcohol", label: "Alcohol" },
];
const NOTHING: EnergyProfile = { protein: 0, carbs: 0, fat: 0, alcohol: 0 };
const partsOf = (alcohol: boolean) => (alcohol ? PARTS : PARTS.slice(0, 3));

/** De dónde sale la energía de un alimento: el alto de cada barra es su parte del total y arriba va el valor. */
export function EnergyBars({
  profile,
  alcohol,
  className,
  children,
}: {
  profile: EnergyProfile | null;
  alcohol: boolean;
  className?: string;
  /** Lo que dice cada una. */
  children: (part: AtwaterPartKey) => ReactNode;
}) {
  const of = profile ?? NOTHING;
  return (
    <dl className={cn("grid min-h-0 auto-cols-fr grid-flow-col gap-2.5", className)}>
      {partsOf(alcohol).map(({ key, label, short }) => {
        const share = of[key];
        // Una parte muy chica se ve como una línea, no como nada.
        const height = `max(${share}%, min(${share * 10}px, 0.375rem))`;
        return (
          <div key={key} className="grid min-h-0 min-w-0 grid-rows-[minmax(0,1fr)_auto] gap-y-2">
            <dt className="order-2 whitespace-nowrap text-center text-subheadline text-foreground/80">
              {/* Con una cuarta barra hay menos lugar para el nombre largo. */}
              {alcohol && short ? short : label}
            </dt>
            <dd className="relative mt-[1.875rem]">
              <span
                aria-hidden
                className="absolute inset-0 overflow-hidden rounded-[1.25rem] bg-white/[0.62] [container-type:size] more-contrast:outline more-contrast:outline-1 more-contrast:-outline-offset-1 more-contrast:outline-input forced-colors:border"
              >
                <span
                  className="absolute inset-0 [forced-color-adjust:none]"
                  style={{
                    transform: `translateY(calc(100% - ${height}))`,
                    // Con poco relleno la punta es más chata: con la redondez entera quedaría en pico.
                    borderRadius: `min(1.25rem, ${share / 2}cqh)`,
                    background: COLORS[key],
                  }}
                />
              </span>
              <span
                className="pointer-events-none absolute inset-0"
                style={{ transform: `translateY(-${share}%)` }}
              >
                <span className="absolute -inset-x-1 bottom-[0.3125rem] whitespace-nowrap text-center text-title-3 font-medium tabular-nums">
                  {children(key)}
                </span>
              </span>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
