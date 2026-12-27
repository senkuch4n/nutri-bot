import {
  WEEKDAY_LABELS, formatPlanKcal, planPeak, shortMealNames, type EnergyShares, type PlanDayShape, type PlanMealShape, type PlanShape,
} from "@nutri-bot/core";
import { cn } from "@/lib/utils";

// La columna de una plantilla: una comida, o un día entero de una semana. En la lista; las de la plantilla abierta, que se mueven, están
// en template-editor/hero-columns.tsx. Es tan alta como sus kcal y está hecha de lo que da esa energía, con los tres verdes de la familia (alimentos/food-facts.tsx). Es dibujo: quien la usa la dice en palabras con
// describePlanColumn o describePlanShape.

export const MACROS = [
  { key: "protein", label: "Proteínas", color: "oklch(0.42 0.1 var(--brand-hue))" },
  { key: "carbs", label: "Carbohidratos", color: "oklch(0.68 0.11 var(--brand-hue))" },
  { key: "fat", label: "Grasas", color: "oklch(0.86 0.065 var(--brand-hue))" },
] as const;
const [PROTEIN, CARBS, FAT] = MACROS;
/** Energía que no viene de los tres: la del alcohol, que casi nunca está. */
export const ALCOHOL = "oklch(0.74 0.005 286)";

const percent = (share: number) => `${(share * 100).toFixed(2)}%`;

type Measured = { kcal: number | null; shares: EnergyShares | null; lines: number[] };

/** Cada verde se apoya delante del siguiente, con sus hombros redondeados. */
function Fill({ kcal, shares, max }: Omit<Measured, "lines"> & { max: number }) {
  if (!kcal) return null;
  const layer = "absolute inset-x-0 bottom-0 rounded-t-[var(--r)] [forced-color-adjust:none]";
  return (
    <span
      className="absolute inset-x-0 bottom-0 overflow-hidden rounded-[var(--r)] [forced-color-adjust:none]"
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

/** Con más comidas que estas los nombres no entran uno al lado del otro: cada una pasa a su propio renglón, acostada. */
const MOST_COLUMNS = 6;
/** La ola de la primera vez: de izquierda a derecha en cada plan, y de un plan al siguiente. En ms. */
const COLUMN_STEP = 20;
const PLAN_STEP = 30;
const LAST_PLAN = 8;

/**
 * El día de un plan en chico, para la lista: una columna por comida (o por día, en una semana) con su nombre debajo. La más alta llena
 * el dibujo, como en la plantilla abierta: se compara dentro del plan, y entre planes lo dice la cifra. Las kcal de cada columna
 * aparecen al apuntar o enfocar el link que lo contiene (`group/plan`), en un lugar que ya está reservado.
 */
export function PlanSkyline({ shape, order = 0, className }: { shape: PlanShape; /** Lugar en la lista. */ order?: number; className?: string }) {
  const { weekly, days } = shape;
  const columns = weekly ? days : days[0]!.meals;
  if (columns.length === 0) return null;
  const short = weekly ? days.map(({ weekday }) => WEEKDAY_LABELS[weekday!].short) : shortMealNames(days[0]!.meals.map(({ name }) => name));
  const max = Math.max(1, ...columns.map(planPeak));
  if (columns.length > MOST_COLUMNS && !weekly) return <MealRows meals={days[0]!.meals} names={short} max={max} />;
  return (
    <span
      aria-hidden
      className={cn("grid grid-rows-[minmax(0,1fr)_auto] gap-x-1.5 [--pipe-r:0.375rem] [--pipe:2px] [--r:0.625rem] [--write:3px]", className)}
      style={{ gridTemplateColumns: columns.map((column) => `minmax(0, ${columnWidth(column)}fr)`).join(" ") }}
    >
      {columns.map((column, i) => (
        <span key={i} className="row-span-2 grid min-w-0 grid-rows-subgrid gap-y-1.5">
          <span className="relative mt-5 min-h-0">
            {/* El piso: también está donde no hay nada cargado. */}
            <span className="absolute inset-x-0 bottom-0 h-1.5 rounded-full bg-[oklch(0.48_0.11_var(--brand-hue)/0.12)] forced-colors:border" />
            <span className="absolute inset-0 overflow-hidden rounded-[var(--r)]">
              {/* Sube desde el piso al aparecer. En CSS: corre con el HTML del servidor, y sin soporte la columna ya está arriba. */}
              <span
                className="absolute inset-0 transition-transform duration-[480ms] ease-out-soft [transform:translateY(0)] motion-safe:[@starting-style]:[transform:translateY(100%)]"
                style={{ transitionDelay: `${Math.min(order, LAST_PLAN) * PLAN_STEP + i * COLUMN_STEP}ms` }}
              >
                <Inside column={column} max={max} />
              </span>
            </span>
            {column.kcal === null ? null : (
              <span
                className="absolute -inset-x-2 pb-0.5 text-center text-caption font-medium tabular-nums opacity-0 transition-opacity duration-hover group-hover/plan:opacity-100 group-focus-visible/plan:opacity-100 sm:text-footnote sm:font-medium"
                style={{ bottom: `max(${percent(planPeak(column) / max)}, 0.375rem)` }}
              >
                {formatPlanKcal(column.kcal)}
              </span>
            )}
          </span>
          <span
            className={cn(
              "text-balance break-words text-center text-caption leading-[1.2] text-muted-foreground hyphens-auto [hyphenate-limit-chars:11_4_4]",
              "-mx-0.5",
              // Con lugar para dos renglones siempre: los planes de una misma fila se apoyan en la misma línea.
              !weekly && "min-h-[2.4em]",
            )}
          >
            {short[i]}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Muchas comidas: una por renglón, con su nombre entero al lado y el largo según sus kcal. */
function MealRows({ meals, names, max }: { meals: readonly PlanMealShape[]; names: readonly string[]; max: number }) {
  return (
    <span aria-hidden data-rows className="mt-4 grid grid-cols-[auto_minmax(0,1fr)_2.25rem] items-center gap-x-2.5 gap-y-1.5 self-start text-footnote text-muted-foreground">
      {meals.map(({ id, kcal, shares }, i) => (
        <span key={id} className="contents">
          <span>{names[i]}</span>
          <span className="flex h-2.5 overflow-hidden rounded-full [forced-color-adjust:none]" style={{ width: `max(${percent((kcal ?? 0) / max)}, 0.375rem)`, background: ALCOHOL }}>
            {MACROS.map(({ key: macro, color }) => (shares ? <span key={macro} style={{ width: percent(shares[macro]), background: color }} /> : null))}
          </span>
          <span className="text-right font-medium tabular-nums text-foreground opacity-0 transition-opacity duration-hover group-hover/plan:opacity-100 group-focus-visible/plan:opacity-100">
            {kcal === null ? null : formatPlanKcal(kcal)}
          </span>
        </span>
      ))}
    </span>
  );
}
