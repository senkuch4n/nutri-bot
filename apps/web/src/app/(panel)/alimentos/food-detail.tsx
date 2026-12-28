"use client";

import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { animateSingleValue, useMotionValue, useReducedMotionConfig } from "motion/react";
import { energySource } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { Label } from "@/components/primitives/label";
import { Switch } from "@/components/primitives/switch";
import { ButtonLink, cn } from "@/components/ui";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { springs } from "@/lib/motion";
import { EnergyBars } from "./food-bars";
import { foodDetailId, kcalText, upTo1, whole, type FoodItem } from "./food-row";
import { PortionField, PortionSlider, usePortion } from "./portion-control";

/** De 0 a 1: con el umbral de reposo por defecto terminaría con un saltito. */
const GROW = { ...springs.standard, restDelta: 0.0008, restSpeed: 0.005 };

/**
 * El alimento abierto, debajo de su fila y del ancho de la tabla. Crece y se cierra con un solo resorte: volver a tocar la fila a
 * mitad de camino lo da vuelta desde donde está.
 */
export const FoodDetail = memo(function FoodDetail({
  food,
  open,
  still,
  active,
  showGroup,
  lastPortion,
  onToggle,
  onGrow,
  onGone,
}: {
  food: FoodItem;
  open: boolean;
  /** Ya estaba abierto al llegar: no crece. */
  still: boolean;
  active: boolean;
  /** Donde el título no dice su grupo: en una búsqueda o entre los que no se usan. */
  showGroup: boolean;
  /** La porción es de la pantalla: se conserva al pasar de un alimento a otro. */
  lastPortion: RefObject<string>;
  onToggle: (food: FoodItem, active: boolean) => void;
  /** Cada cuadro mientras crece o se achica. `height` es lo que mide entero. */
  onGrow: (id: string, progress: number, height: number) => void;
  onGone: (id: string) => void;
}) {
  const reduced = useReducedMotionConfig();
  const box = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const grow = useMotionValue(still ? 1 : 0);
  // React escribe solo el primer alto; después lo hace el resorte, directo en el DOM.
  const [first] = useState(() => (still ? undefined : { height: 0, opacity: 0 }));

  useLayoutEffect(
    () =>
      grow.on("change", (p) => {
        if (!box.current || !plate.current) return;
        const height = plate.current.offsetHeight;
        box.current.style.height = p === 1 ? "" : `${height * p}px`;
        box.current.style.opacity = String(Math.min(1, Math.max(0, p * 2)));
        onGrow(food.id, p, height);
      }),
    [grow, food.id, onGrow],
  );
  useLayoutEffect(() => {
    const target = open ? 1 : 0;
    const settled = () => {
      if (!open) onGone(food.id);
    };
    if (reduced) {
      grow.jump(target);
      settled();
    } else if (grow.get() !== target || grow.isAnimating()) animateSingleValue(grow, target, { ...GROW, onComplete: settled });
    // `reduced` solo decide cómo se llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, grow, food.id, onGone]);

  const portion = usePortion(lastPortion.current);
  useEffect(() => {
    if (portion.grams > 0) lastPortion.current = portion.text;
  }, [portion.grams, portion.text, lastPortion]);
  const scale = portion.grams / 100;
  const grams = { protein: food.proteinPer100, carbs: food.carbsPer100, fat: food.fatPer100, alcohol: food.alcoholPer100 ?? 0 };
  const { main } = energySource(grams);
  const switchId = useId();

  return (
    <div
      ref={box}
      id={foodDetailId(food.id)}
      role="region"
      aria-label={food.name}
      inert={!open}
      style={first}
      className={cn("relative overflow-clip [overflow-clip-margin:4px]", reduced && "animate-fade-in")}
    >
      <div ref={plate} className="pb-3 pt-1">
        <BrandSurface swell={1 + portion.fill * 0.5} className="rounded-[1.75rem] more-contrast:border more-contrast:border-input">
          <div className="flex flex-col p-5 lg:grid lg:min-h-[20.5rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:grid-rows-[auto_auto_minmax(0,1fr)_auto] lg:gap-x-8 lg:p-6 min-[1321px]:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] min-[1321px]:gap-x-12">
            {/* En el celular, un nombre largo ocupa su renglón y el interruptor baja al siguiente. */}
            <div className="flex flex-wrap items-start justify-end gap-x-6 lg:row-span-2 lg:flex-nowrap">
              <div className="mr-auto min-w-0">
                {showGroup ? (
                  <p className="mb-2 mt-1.5 inline-flex h-8 items-center whitespace-nowrap rounded-full bg-white/85 px-3.5 text-callout font-medium">
                    {foodGroupShortLabel(food.group)}
                  </p>
                ) : null}
                <h2 className={cn("text-balance break-words py-2 font-medium", food.name.length > 80 ? "text-headline font-medium" : "text-title-2 font-medium")}>
                  {food.name}
                </h2>
              </div>
              <div className="flex min-h-11 shrink-0 items-center gap-3">
                <Label htmlFor={switchId} className="cursor-pointer whitespace-nowrap text-callout font-normal">
                  En tus planes
                </Label>
                <Switch
                  id={switchId}
                  tone="brand"
                  checked={active}
                  onCheckedChange={(next) => onToggle(food, next)}
                  aria-label={`En tus planes: ${food.name}`}
                  title="Aparece al armar planes y plantillas"
                />
              </div>
            </div>
            <div className="flex items-end justify-between gap-4 pt-4 lg:col-start-1 lg:row-start-3 lg:self-end">
              <p className="-ml-[0.04em] text-[4.5rem] font-medium leading-[0.98] tracking-[-0.05em] tabular-nums min-[1321px]:text-[5.5rem]">
                {kcalText(food.kcalPer100 * scale)}
              </p>{" "}
              <PortionField portion={portion} label="kcal en" className="mb-2 shrink-0 text-body text-foreground/80" fieldClassName="bg-white/85 max-lg:min-h-11" />
            </div>
            <PortionSlider portion={portion} className="lg:col-start-1 lg:row-start-4" />
            <p className="text-subheadline text-foreground/80 max-lg:mt-3 lg:col-start-2 lg:row-start-1 lg:flex lg:min-h-11 lg:items-center">
              {main ? `${main.percent} % de la energía viene de ${main.label}` : "No aporta energía"}
            </p>
            <EnergyBars
              profile={food.profile}
              alcohol={grams.alcohol > 0}
              className="max-lg:h-48 lg:col-start-2 lg:row-span-2 lg:row-start-2"
            >
              {(part) => (
                <>
                  {upTo1.format(grams[part] * scale)} g
                  <span className="sr-only">, {whole.format(food.profile?.[part] ?? 0)} % de la energía</span>
                </>
              )}
            </EnergyBars>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 lg:col-start-2 lg:row-start-4 lg:self-center">
              <dl className="flex gap-x-5">
                <Fact label="Fibra" per100={food.fiberPer100} scale={scale} unit="g" />
                <Fact label="Sodio" per100={food.sodiumMgPer100} scale={scale} unit="mg" />
              </dl>
              <ButtonLink href={`/alimentos/${food.id}`} variant="secondary" className="ml-auto shrink-0 rounded-full bg-white/85 hover:bg-white">
                Ver ficha completa
              </ButtonLink>
            </div>
          </div>
        </BrandSurface>
      </div>
    </div>
  );
});

/** null = la tabla no lo informa: no es un 0. */
function Fact({ label, per100, scale, unit }: { label: string; per100: number | null; scale: number; unit: "g" | "mg" }) {
  return (
    <div className="flex items-baseline gap-2 whitespace-nowrap">
      <dt className="text-subheadline text-foreground/80">{label}</dt>
      <dd className={cn("text-body-lg tabular-nums", per100 === null ? "text-foreground/80" : "font-medium")}>
        {per100 === null ? "Sin dato" : `${(unit === "mg" ? whole : upTo1).format(per100 * scale)} ${unit}`}
      </dd>
    </div>
  );
}
