import type { PlanDayShape, PlanMealShape } from "@nutri-bot/core";
import { cn } from "@/lib/utils";

// Lo que comparten las columnas de la plantilla abierta (template-editor/hero-columns.tsx): los tres verdes de la familia
// (alimentos/food-facts.tsx), el ancho de cada una y cómo se dibuja lo que no tiene kcal.

export const MACROS = [
  { key: "protein", label: "Proteínas", color: "oklch(0.42 0.1 var(--brand-hue))" },
  { key: "carbs", label: "Carbohidratos", color: "oklch(0.68 0.11 var(--brand-hue))" },
  { key: "fat", label: "Grasas", color: "oklch(0.86 0.065 var(--brand-hue))" },
] as const;
const [, CARBS] = MACROS;
/** Energía que no viene de los tres: la del alcohol, que casi nunca está. */
export const ALCOHOL = "oklch(0.74 0.005 286)";

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

/** Lo que no tiene kcal está escrito, no medido: se dibuja como renglones y nunca con un alto. */
export function Lines({ lines, className }: { lines: number[]; className?: string }) {
  if (lines.length === 0) return null;
  return (
    <span className={cn("absolute inset-x-[20%] bottom-[10%] grid gap-[var(--write)]", className)}>
      {lines.slice(0, 6).map((length, i) => (
        <span
          key={i}
          className="h-[var(--write)] rounded-full [forced-color-adjust:none]"
          style={{ width: percent(Math.min(1, Math.max(0.45, length / 60))), background: CARBS.color }}
        />
      ))}
    </span>
  );
}

/** Una comida con opciones necesita ancho para mostrarlas. */
export const columnWidth = (column: PlanMealShape | PlanDayShape) => ("choices" in column && column.choices ? Math.max(1, column.choices.length * 0.6) : 1);
