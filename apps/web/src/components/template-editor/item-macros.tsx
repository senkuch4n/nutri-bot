"use client";

import { formatAtwaterPart, formatGrams, formatKcalOneDecimal, formatMacroAmount, formatPlanKcal, type AtwaterBreakdown, type Macros } from "@nutri-bot/core";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import { Button } from "@/components/ui";

/** Lo que aporta un alimento y, si es uno en gramos, la cuenta de Atwater que en un plan muestra KcalBreakdownPopover. */
export function ItemMacros({ name, macros, share, breakdown }: {
  name: string;
  macros: Macros;
  /** Qué parte de la comida es, de 0 a 1; null si es una opción entre varias. */
  share: number | null;
  breakdown: AtwaterBreakdown | null;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-subheadline tabular-nums text-muted-foreground">
      <span className="font-medium text-foreground">
        {`${formatPlanKcal(macros.kcal)} kcal${share ? `, ${Math.round(share * 100)} % de la comida` : ""}`}
      </span>
      {([["Proteínas", macros.protein], ["Carbohidratos", macros.carbs], ["Grasas", macros.fat], ["Fibra", macros.fiber]] as const).map(([label, grams]) => (
        <span key={label} className="whitespace-nowrap">{`${label} ${formatMacroAmount(grams, "g")}`}</span>
      ))}
      {breakdown ? (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Ver la cuenta de las kcal de ${name}`}
              className="-ml-2.5 rounded-full px-2.5 text-muted-foreground hover:text-foreground"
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
