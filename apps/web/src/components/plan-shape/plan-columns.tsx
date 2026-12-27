import type { CSSProperties } from "react";
import { type EnergyShares, type PlanDayShape, type PlanMealShape, type PlanShape } from "@nutri-bot/core";
import { cn } from "@/lib/utils";

// La columna de una plantilla: una comida, o un día entero de una semana. En la lista; las de la plantilla abierta, que se mueven, están
// en template-editor/hero-columns.tsx. Es tan alta como sus kcal y está hecha de lo que da esa
// energía, con los tres verdes de la familia (alimentos/food-facts.tsx). Es dibujo: quien la usa la dice en palabras con
// describePlanColumn o describePlanShape.

export const MACROS = [
  { key: "protein", label: "Proteínas", color: "oklch(0.42 0.1 var(--brand-hue))" },
  { key: "carbs", label: "Carbohidratos", color: "oklch(0.68 0.11 var(--brand-hue))" },
  { key: "fat", label: "Grasas", color: "oklch(0.86 0.065 var(--brand-hue))" },
] as const;
const [PROTEIN, CARBS, FAT] = MACROS;
/** Energía que no viene de los tres: la del alcohol, que casi nunca está. */
export const ALCOHOL = "oklch(0.74 0.005 286)";

export const RAIL_ON_WHITE = "[--rail:oklch(0.48_0.11_var(--brand-hue)/0.08)]";
const RAIL =
  "relative block overflow-hidden rounded-[var(--r)] bg-[var(--rail)] more-contrast:outline more-contrast:outline-1 more-contrast:-outline-offset-1 more-contrast:outline-input forced-colors:border";
const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

type Measured = { kcal: number | null; shares: EnergyShares | null; lines: number[] };

/** Cada verde se apoya delante del siguiente, con sus hombros redondeados. */
function Fill({ kcal, shares, max }: Omit<Measured, "lines"> & { max: number }) {
  if (!kcal) return null;
  const layer = "absolute inset-x-0 bottom-0 rounded-t-[var(--r)] [forced-color-adjust:none]";
  return (
    <span
      className="absolute inset-x-0 bottom-0 overflow-hidden rounded-[inherit] [forced-color-adjust:none]"
      style={{ height: `max(${percent(kcal / max)}, 0.375rem)`, background: shares && !shares.alcohol ? FAT.color : ALCOHOL }}
    >
      {shares ? (
        <>
          {shares.alcohol ? <span className={layer} style={{ height: percent(1 - shares.alcohol), background: FAT.color }} /> : null}
          <span className={layer} style={{ height: percent(shares.protein + shares.carbs), background: CARBS.color }} />
          <span className={layer} style={{ height: percent(shares.protein), background: PROTEIN.color }} />
        </>
      ) : null}
    </span>
  );
}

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

function Inside({ column, max }: { column: PlanMealShape | PlanDayShape; max: number }) {
  if ("choices" in column && column.choices) {
    // Una o la otra: las opciones van una al lado de la otra en el mismo riel, cada una con su alto.
    return (
      <span className="absolute inset-0 flex gap-[var(--pipe)] rounded-[inherit]">
        {column.choices.map((choice, i) => (
          <span key={i} className="relative min-w-0 flex-1 overflow-hidden rounded-[var(--pipe-r)] [--r:var(--pipe-r)]">
            <Fill {...choice} max={max} />
            <Lines lines={choice.lines} className="inset-x-[12%] bottom-[var(--pipe)] [&>span]:!w-full" />
          </span>
        ))}
      </span>
    );
  }
  if (column.kcal === null) return <Lines lines={column.lines} />;
  return <Fill {...column} max={max} />;
}

/** Una comida con opciones necesita ancho para mostrarlas. */
export const columnWidth = (column: PlanMealShape | PlanDayShape) => ("choices" in column && column.choices ? Math.max(1, column.choices.length * 0.6) : 1);

/** El horizonte en chico, para la lista. `scales` es la medida de todas (planScales): una columna más alta siempre es más kcal. */
export function PlanSkyline({ shape, scales, className }: { shape: PlanShape; scales: { meal: number; day: number }; className?: string }) {
  const columns = shape.weekly ? shape.days : shape.days[0]!.meals;
  const max = shape.weekly ? scales.day : scales.meal;
  return (
    <span
      aria-hidden
      className={cn("flex w-full items-stretch gap-[var(--gap)] [--pipe-r:calc(var(--r)*0.6)] [--pipe:2px] [--write:3px]", RAIL_ON_WHITE, className)}
    >
      {columns.length === 0 ? <span className={RAIL} style={skylineWidth(1)} /> : null}
      {columns.map((column, i) => (
        <span key={i} className={RAIL} style={columns.length >= 7 ? { flex: "1 1 0", minWidth: 0 } : skylineWidth(columnWidth(column))}>
          <Inside column={column} max={max} />
        </span>
      ))}
    </span>
  );
}

/** Un sexto del ancho cada una: cuántas comidas tiene es parte de la silueta. */
const skylineWidth = (wide: number): CSSProperties => ({
  minWidth: 0,
  flex: `0 1 calc((100% - 5 * var(--gap)) / 6 * ${wide} + ${wide - 1} * var(--gap))`,
});
