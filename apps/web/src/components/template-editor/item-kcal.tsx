"use client";

import { useState } from "react";
import {
  formatAtwaterPart, formatGrams, formatKcalOneDecimal, formatMacroAmount, formatMacrosLine, type AtwaterBreakdown, type Macros,
} from "@nutri-bot/core";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";

/**
 * Las kcal de un renglón. Al pasar el mouse o tocarlas muestra los macros del ítem (también los de una receta, y la fibra) y,
 * si es un alimento en gramos, la cuenta de Atwater que en un plan muestra KcalBreakdownPopover.
 */
export function ItemKcal({ name, macros, breakdown }: { name: string; macros: Macros | null; breakdown: AtwaterBreakdown | null }) {
  const [open, setOpen] = useState(false);
  if (!macros) return <span className="whitespace-nowrap text-subheadline text-muted-foreground">sin kcal</span>;
  const kcal = formatMacroAmount(macros.kcal, "kcal");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${kcal} de ${name}: ver macros`}
          onPointerEnter={(e) => {
            if (e.pointerType === "mouse") setOpen(true);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") setOpen(false);
          }}
          className="touch-target relative whitespace-nowrap rounded-md underline decoration-foreground/20 decoration-dotted underline-offset-4 hover:decoration-foreground more-contrast:decoration-foreground"
        >
          {kcal}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 text-callout" side="top" align="end" onOpenAutoFocus={(e) => e.preventDefault()}>
        <p className="font-medium">{breakdown ? `Porción de ${formatGrams(breakdown.grams)}` : name}</p>
        <p className="mt-1 text-pretty tabular-nums">{formatMacrosLine(macros, { includeFiber: true })}</p>
        {breakdown ? (
          <>
            <ul className="mt-2 space-y-0.5 text-footnote tabular-nums text-muted-foreground">
              {breakdown.parts.map((part) => <li key={part.key}>{formatAtwaterPart(part)}</li>)}
              <li>Total {formatKcalOneDecimal(breakdown.totalKcal)}</li>
            </ul>
            {Math.abs(breakdown.totalKcal - macros.kcal) >= 0.1 ? (
              <p className="mt-2 text-footnote text-muted-foreground">
                Este alimento tiene kcal cargadas a mano que no coinciden con el cálculo por macros.
              </p>
            ) : null}
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
