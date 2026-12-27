import { PLAN_SHAPE_TEXT, WEEKDAY_LABELS, formatPlanKcal, type PlanMealShape, type PlanShape, type Weekday } from "@nutri-bot/core";
import { cn } from "@/lib/utils";

// El dibujo de una plantilla: las comidas del día apiladas en orden, cada una tan alta como sus kcal. Una semana son siete
// pilas. Es decorativo (aria-hidden): quien lo usa dice lo mismo en palabras con describePlanShape.

const TINT = "bg-[oklch(0.48_0.11_var(--brand-hue)/0.22)] more-contrast:outline more-contrast:outline-1 more-contrast:outline-input forced-colors:border";
const GLASS = "bg-white/[var(--glass,0.62)] more-contrast:outline more-contrast:outline-1 more-contrast:outline-input forced-colors:border";
/** Sin kcal no hay medida: contorno punteado, nunca un tamaño. */
const UNKNOWN = "shrink-0 border border-dashed";

/** Pilas chicas de los estantes. `max` es la escala de todas (planScale); el alto lo pone `className`. */
export function ShelfPiles({ shape, max, className }: { shape: PlanShape; max: number; className?: string }) {
  const { weekly, days } = shape;
  if (days.every((day) => day.meals.length === 0)) {
    return <span aria-hidden className={cn("flex items-end", className)}><span className="w-full border-t-2" /></span>;
  }
  return (
    <span aria-hidden className={cn("grid auto-cols-fr grid-flow-col gap-0.5", className)}>
      {days.map((day, i) => (
        <span key={i} className="flex h-full min-w-0 flex-col justify-end gap-0.5">
          {day.meals.map(({ id, kcal, options }) => {
            const radius = weekly ? "rounded-[1px]" : "rounded-[0.1875rem]";
            if (kcal === null) return <span key={id} className={cn(UNKNOWN, "h-2 border-input", radius)} />;
            const style = { height: `max(3px, calc(${(kcal / max) * 100}% - 2px))` };
            // Opciones, una al lado de la otra: es una o la otra. En las columnas de una semana no entran.
            return options && !weekly ? (
              <span key={id} className="flex shrink-0 gap-0.5" style={style}>
                {Array.from({ length: options.counted }, (_, n) => <span key={n} className={cn("min-w-0 flex-1", TINT, radius)} />)}
              </span>
            ) : (
              <span key={id} className={cn("shrink-0", TINT, radius)} style={style} />
            );
          })}
        </span>
      ))}
    </span>
  );
}

/** En la superficie la pila usa el alto que hay, para que cada comida se lea; con menos kcal que estas, no lo llena. */
const SURFACE_MIN_SCALE = 1200;

/**
 * Pila grande de la superficie: nombre y kcal en cada comida; en una semana, siete columnas con su día. Con `open` la columna
 * también elige el día, para el mouse: con teclado y lector de pantalla se elige en el selector de al lado.
 */
export function SurfacePiles({
  shape,
  open,
  className,
}: {
  shape: PlanShape;
  open?: { day: Weekday | null; onDay: (day: Weekday) => void };
  className?: string;
}) {
  const max = Math.max(SURFACE_MIN_SCALE, ...shape.days.map((day) => day.kcal ?? 0));
  const height = (kcal: number) => ({ height: `calc(${(kcal / max) * 100}% - 3px)` });
  return (
    <div aria-hidden className={cn("grid auto-cols-fr grid-flow-col grid-rows-[minmax(0,1fr)] gap-1.5", className)}>
      {shape.days.map(({ weekday, meals }, i) => {
        const content = (
          <>
            <span className="flex min-h-0 flex-1 flex-col justify-end gap-[3px]">
              {meals.map((meal) =>
                shape.weekly ? (
                  <WeekBlock key={meal.id} meal={meal} style={meal.kcal === null ? undefined : height(meal.kcal)} />
                ) : (
                  <DayBlock key={meal.id} meal={meal} style={meal.kcal === null ? undefined : height(meal.kcal)} />
                ),
              )}
            </span>
            {weekday ? <span className="pt-2 text-center text-subheadline text-foreground/80 group-data-[selected=true]/day:font-semibold group-data-[selected=true]/day:text-foreground">{WEEKDAY_LABELS[weekday].short}</span> : null}
          </>
        );
        if (!open || !weekday) return <div key={i} className="flex min-w-0 flex-col">{content}</div>;
        return (
          <button
            key={i}
            type="button"
            tabIndex={-1}
            data-selected={weekday === open.day}
            onClick={() => open.onDay(weekday)}
            className={cn(
              "group/day flex min-w-0 flex-col rounded-lg",
              weekday === open.day ? "[--glass:1]" : cn("hover:[--glass:0.85]", open.day && "[--glass:0.45]"),
            )}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}

type BlockProps = { meal: PlanMealShape; style: { height: string } | undefined };

function WeekBlock({ meal: { kcal, options }, style }: BlockProps) {
  if (kcal === null) return <span className={cn(UNKNOWN, "h-4 rounded-sm border-foreground")} />;
  if (!options) return <span className={cn("min-h-0 rounded-sm transition-colors duration-hover", GLASS)} style={style} />;
  return (
    <span className="flex min-h-0 gap-[3px]" style={style}>
      {Array.from({ length: options.counted }, (_, i) => <span key={i} className={cn("min-w-0 flex-1 rounded-[0.1875rem]", GLASS)} />)}
    </span>
  );
}

function DayBlock({ meal: { name, kcal, options }, style }: BlockProps) {
  const label = (
    // Sin lugar para un renglón, el texto no se muestra cortado.
    <span className="absolute inset-x-3 inset-y-0 flex items-center justify-between gap-3 text-subheadline tabular-nums lg:text-callout [@container_(max-height:0.875rem)]:invisible">
      <span className="truncate">{name}{options && options.total > 1 ? `, 1 de ${options.total}` : ""}</span>
      <span className="shrink-0 font-medium">{kcal === null ? PLAN_SHAPE_TEXT.noKcal : formatPlanKcal(kcal)}</span>
    </span>
  );
  const block = "relative min-h-0 [container-type:size]";
  if (kcal === null) return <span className={cn(block, UNKNOWN, "h-8 rounded-[0.625rem] border-foreground")}>{label}</span>;
  if (!options || options.counted < 2) return <span className={cn(block, "rounded-[0.625rem]", GLASS)} style={style}>{label}</span>;
  // Una comida para elegir se apoya en tantas patas como opciones con kcal hay.
  return (
    <span className="flex min-h-0 flex-col gap-[3px]" style={style}>
      <span className={cn(block, "flex-[78] rounded-[0.625rem] rounded-b", GLASS)}>{label}</span>
      <span className="flex min-h-0 flex-[22] gap-[3px]">
        {Array.from({ length: options.counted }, (_, i) => <span key={i} className={cn("min-w-0 flex-1 rounded", GLASS)} />)}
      </span>
    </span>
  );
}
