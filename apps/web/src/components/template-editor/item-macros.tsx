"use client";

import { formatAtwaterPart, formatGrams, formatKcalOneDecimal, formatMacroAmount, type AtwaterBreakdown, type Macros } from "@nutri-bot/core";
import { MACROS } from "@/components/plan-shape/plan-columns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import { Button } from "@/components/ui";

/** Los macros de un renglón abierto y, si es un alimento en gramos, la cuenta de Atwater que en un plan muestra KcalBreakdownPopover. */
export function ItemMacros({ name, macros, breakdown }: { name: string; macros: Macros; breakdown: AtwaterBreakdown | null }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 px-3 pb-2.5 text-subheadline tabular-nums text-muted-foreground">
      {MACROS.map(({ key, label, color }) => (
        <span key={key} className="flex items-center gap-1.5 whitespace-nowrap">
          <span aria-hidden className="size-2 rounded-full [forced-color-adjust:none]" style={{ background: color }} />
          {label} {formatMacroAmount(macros[key], "g")}
        </span>
      ))}
      <span className="whitespace-nowrap">Fibra {formatMacroAmount(macros.fiber, "g")}</span>
      {breakdown ? (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Ver la cuenta de las kcal de ${name}`}
              className="-ml-1 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
            >
              Ver la cuenta
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 text-callout" side="top" align="end">
            <p className="font-medium">Porción de {formatGrams(breakdown.grams)}</p>
            <ul className="mt-1 space-y-0.5 text-footnote tabular-nums text-muted-foreground">
              {breakdown.parts.map((part) => <li key={part.key}>{formatAtwaterPart(part)}</li>)}
              <li>Total {formatKcalOneDecimal(breakdown.totalKcal)}</li>
            </ul>
            {Math.abs(breakdown.totalKcal - macros.kcal) >= 0.1 ? (
              <p className="mt-2 text-footnote text-muted-foreground">
                Este alimento tiene kcal cargadas a mano que no coinciden con el cálculo por macros.
              </p>
            ) : null}
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
