"use client";

import { curvePoints, softPath } from "@/lib/soft-curve";
import type { SeriesPoint } from "@/lib/evolution-series";
import "./ficha.css";

/** Más que esto no se lee: quedan los últimos, y el resto está en la tabla. */
const SHOWN = 8;
const shortDay = new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "2-digit" });

/** Una medida en el tiempo, con el trazo del Resumen y el valor escrito en cada punto. */
export function MeasureCurve({ points, label, unit, decimals = 1 }: { points: readonly SeriesPoint[]; label: string; unit?: string; decimals?: number }) {
  const shown = points.slice(-SHOWN);
  const number = new Intl.NumberFormat("es-AR", { maximumFractionDigits: decimals });
  const spots = curvePoints(shown.map((p) => ({ at: p.date.getTime(), value: p.value })));
  const summary = shown.map((p) => `${shortDay.format(p.date)}: ${number.format(p.value)}${unit ? ` ${unit}` : ""}`).join("; ");
  return (
    <div role="img" aria-label={`${label}. ${summary}`} className="relative h-44">
      <div className="absolute inset-x-5 bottom-10 top-8">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <path className="weight-line" vectorEffect="non-scaling-stroke" d={softPath(spots)} />
        </svg>
        {spots.map(({ x, y }, i) => (
          <span key={i} className="absolute inset-y-0 w-0" style={{ left: `${x}%` }}>
            <span className="weight-dot absolute -ml-1.5 -mt-1.5 scale-75" style={{ top: `${y}%` }} />
            <span className="absolute -translate-x-1/2 -translate-y-[1.9rem] text-footnote font-medium tabular-nums" style={{ top: `${y}%` }}>
              {number.format(shown[i]!.value)}
            </span>
            <span className="absolute -bottom-10 -translate-x-1/2 text-footnote tabular-nums text-muted-foreground">{shortDay.format(shown[i]!.date)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
