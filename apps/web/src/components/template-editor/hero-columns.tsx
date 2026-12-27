"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import * as Tabs from "@radix-ui/react-tabs";
import { animateSingleValue, cancelFrame, frame, m, useMotionValue, useReducedMotionConfig } from "motion/react";
import {
  WEEKDAY_LABELS, describePlanColumn, formatPlanKcal, planPeak, planTrack, shortMealNames, type PlanDayShape, type PlanMealShape, type PlanShape,
} from "@nutri-bot/core";
import { Lines, columnWidth } from "@/components/plan-shape/plan-columns";
import { cn } from "@/components/ui";
import { gestureIntent, springs } from "@/lib/motion";
import { COLUMN_STEP, EnergyLayers, RollingNumber, useShift, useSpringTo } from "./energy-motion";
import { NOTCH_PAD, nearestColumn, notchPath, releaseVelocity, scrubCenter, type ColumnBox } from "./notch";

interface Column {
  id: string;
  name: string;
  short: string;
  column: PlanDayShape | PlanMealShape;
}

function columnsOf(shape: PlanShape): Column[] {
  if (shape.weekly) {
    return shape.days.map((column) => {
      const { long, short } = WEEKDAY_LABELS[column.weekday!];
      return { id: column.weekday!, name: long, short, column };
    });
  }
  const { meals } = shape.days[0]!;
  const short = shortMealNames(meals.map(({ name }) => name));
  return meals.map((column, i) => ({ id: column.id, name: column.name, short: short[i]!, column }));
}

/** Entre el pie de la columna y el piso que sube. */
const GAP = 2;
/** Alto del dibujo del piso: el nombre en tres renglones y la esquina de la franja. */
const DRAWING = 128;

/**
 * Las columnas de la plantilla abierta: una por comida, o por día en una semana. Son pestañas; el piso se abre debajo de la elegida y
 * se desliza de una a otra, y se lo puede arrastrar.
 *
 * Cada riel lleva `data-column` con el id de su comida (o su día): su lugar y su tamaño se leen con getBoundingClientRect en
 * cualquier momento, también mientras se mueve.
 */
export function HeroColumns({ shape, selected, onSelect }: { shape: PlanShape; selected: string | null; onSelect: (id: string, live: boolean) => void }) {
  const columns = columnsOf(shape);
  const max = planTrack(columns.map(({ column }) => planPeak(column)));
  const few = columns.length <= 3;
  const { listRef, pathRef, trackRef, pressed, handlers } = useNotch(columns, selected, onSelect);

  return (
    <>
      <svg aria-hidden height={DRAWING} className="pointer-events-none absolute inset-x-0 bottom-0 w-full fill-[var(--ground)]">
        <path ref={pathRef} />
      </svg>
      <Tabs.List
        ref={listRef}
        aria-label={shape.weekly ? "Días de la semana" : "Comidas del día"}
        {...handlers}
        // Arrastrar de costado mueve el piso; hacia arriba o abajo sigue siendo el scroll de la página.
        className={cn(
          "relative isolate mt-5 grid h-64 min-w-0 cursor-default touch-pan-y select-none grid-rows-[minmax(0,1fr)_auto] gap-x-2 [--r:1rem] lg:mt-0 lg:h-auto lg:gap-x-2.5 lg:pt-1 lg:[--r:1.375rem] lg:max-[1240px]:gap-x-1.5",
          columns.length > 5 && "max-sm:gap-x-1.5",
        )}
        style={{ gridTemplateColumns: columns.map(({ column }) => `minmax(0, ${columnWidth(column)}fr)`).join(" ") }}
      >
        {/* El riel de la elegida: es uno solo y viaja con el piso. */}
        <span ref={trackRef} aria-hidden className="pointer-events-none absolute left-0 top-0 z-[1] rounded-[var(--r)] bg-white/90 opacity-0 lg:top-1" />
        {columns.map(({ id, name, short, column }, i) => (
          <Tabs.Trigger
            key={id}
            value={id}
            aria-label={describePlanColumn(name, column)}
            className="group/column relative row-span-2 grid min-w-0 grid-rows-subgrid rounded-[var(--r)] text-center focus-visible:outline-offset-[3px]"
          >
            <Rail id={id} column={column} max={max} few={few} dense={shape.weekly} pressed={pressed === id} delay={i * COLUMN_STEP} />
            <ColumnName name={shape.weekly ? short : name} short={short} chosen={id === selected} />
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </>
  );
}

function Rail({
  id,
  column,
  max,
  few,
  dense,
  pressed,
  delay,
}: {
  id: string;
  column: PlanDayShape | PlanMealShape;
  max: number;
  few: boolean;
  /** Siete columnas: la cifra más chica, para que no se toque con la de al lado. */
  dense: boolean;
  pressed: boolean;
  delay: number;
}) {
  const choices = "choices" in column ? column.choices : null;
  const range = "range" in column ? column.range : null;
  const top = useShift(useSpringTo(planPeak(column) / max, { from: 0, delay }), "up", column.kcal ? "0.375rem" : "0px");
  // El riel y lo que contiene se aprietan por separado: entre los dos pasa el riel de la elegida.
  const press = { initial: false, animate: { scale: pressed ? 0.97 : 1 }, transition: springs.quick } as const;
  return (
    <span data-column={id} aria-hidden className="relative block min-h-0 [--pipe-r:0.75rem] [--pipe:0.25rem] [--write:0.375rem]">
      <m.span
        {...press}
        className="absolute inset-0 origin-bottom rounded-[var(--r)] bg-white/[0.62] transition-colors duration-hover group-hover/column:bg-white/[0.78] more-contrast:outline more-contrast:outline-1 more-contrast:-outline-offset-1 more-contrast:outline-input forced-colors:border"
      />
      <m.span {...press} className="absolute inset-0 z-[2] origin-bottom">
        <span className="absolute inset-0 overflow-hidden rounded-[var(--r)]">
          {choices ? (
            // Una o la otra: las opciones van una al lado de la otra en el mismo riel, cada una con su alto.
            <span className="absolute inset-0 flex gap-[var(--pipe)]">
              {choices.map((choice, i) => (
                <span key={i} className="relative min-w-0 flex-1 overflow-hidden rounded-[var(--pipe-r)] [--r:var(--pipe-r)]">
                  <EnergyLayers amount={(choice.kcal ?? 0) / max} shares={choice.shares} axis="up" delay={delay} />
                  <Lines lines={choice.lines} className="inset-x-[12%] bottom-[var(--pipe)] [&>span]:!w-full" />
                </span>
              ))}
            </span>
          ) : column.kcal === null ? (
            <Lines lines={column.lines} className="bottom-5" />
          ) : (
            <EnergyLayers amount={column.kcal / max} shares={column.shares} axis="up" delay={delay} />
          )}
        </span>
        {column.kcal === null ? null : (
          <span {...top} className="absolute inset-0">
            <b
              className={cn(
                "absolute -inset-x-2 bottom-full pb-1 text-center font-medium tabular-nums min-[1241px]:text-title-2 min-[1241px]:font-medium",
                dense ? "text-subheadline font-medium lg:text-body lg:font-medium" : "text-body font-medium lg:text-title-3 lg:font-medium",
              )}
            >
              {range && few ? `${formatPlanKcal(range.min)} a ${formatPlanKcal(range.max)}` : <RollingNumber value={column.kcal} />}
            </b>
          </span>
        )}
      </m.span>
    </span>
  );
}

/** "Colación de la mañana" se parte antes de "de la", no en el medio. */
const together = (name: string) => name.replace(/\b(a|al|con|de|del|el|en|la|las|los|para|por) /gi, "$1\u00a0");

/** Nunca se corta: en dos renglones parejos, y en una columna angosta sin las palabras de enlace. */
function ColumnName({ name, short, chosen }: { name: string; short: string; chosen: boolean }) {
  // Solo se parte una palabra que no entra en ninguna columna, como "Entrenamiento" en el celular.
  const line = "text-balance hyphens-auto break-words [hyphenate-limit-chars:12_4_4]";
  return (
    <span
      className={cn(
        "relative z-[2] -mx-1 block pb-3 pt-3 text-caption leading-[1.2] transition-colors duration-hover [container-type:inline-size] sm:text-subheadline sm:leading-[1.25] min-[1241px]:text-body min-[1241px]:leading-5",
        "!font-medium",
        chosen ? "text-foreground" : "text-foreground/75 more-contrast:text-foreground",
      )}
    >
      {name === short ? (
        <span className={cn("block", line)}>{name}</span>
      ) : (
        <>
          <span className={cn("hidden [@container_(min-width:5.75rem)]:block", line)}>{together(name)}</span>
          <span className={cn("block [@container_(min-width:5.75rem)]:hidden", line)}>{short}</span>
        </>
      )}
    </span>
  );
}

interface Geometry {
  boxes: ColumnBox[];
  /** La franja. */
  width: number;
  /** Dónde empieza la lista, desde el borde de la franja. */
  start: number;
  /** Alto del nombre. */
  name: number;
  rail: number;
}
const sameGeometry = (a: Geometry | null, b: Geometry) => JSON.stringify(a) === JSON.stringify(b);

interface Drag {
  pointer: number;
  /** Qué columna se apretó, y a qué distancia de su centro. */
  index: number;
  grab: number;
  x: number;
  y: number;
  samples: { x: number; t: number }[];
  scrubbing: boolean;
  center: number;
}

/** El piso y el riel de la elegida: un solo par de resortes (dónde y qué ancho) que nadie reinicia, y el arrastre sobre ellos. */
function useNotch(columns: readonly Column[], selected: string | null, onSelect: (id: string, live: boolean) => void) {
  const listRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const trackRef = useRef<HTMLSpanElement>(null);
  const geometry = useRef<Geometry | null>(null);
  const goal = useRef<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const reduced = useReducedMotionConfig();
  const [pressed, setPressed] = useState<string | null>(null);

  const center = useMotionValue(0);
  const size = useMotionValue(0);
  const open = useMotionValue(0);
  /** Al agarrarlo en vuelo: lo que todavía le falta para estar debajo del puntero. */
  const lag = useMotionValue(0);

  const draw = useCallback(() => {
    const at = geometry.current;
    if (!at || !pathRef.current || !trackRef.current) return;
    const width = size.get();
    const left = center.get() - width / 2;
    const shown = open.get();
    pathRef.current.setAttribute(
      "d",
      notchPath({ left: left - NOTCH_PAD, right: left + width + NOTCH_PAD, rise: (at.name - GAP) * shown, width: at.width, height: DRAWING }),
    );
    const { style } = trackRef.current;
    style.width = `${width}px`;
    style.height = `${at.rail}px`;
    style.transform = `translateX(${left - at.start}px)`;
    style.opacity = String(shown);
  }, [center, size, open]);

  const glide = useCallback(
    (index: number, velocity?: number) => {
      const box = geometry.current?.boxes[index];
      if (!box) return;
      const to = box.left + box.width / 2;
      if (reduced || open.get() < 0.01) {
        center.jump(to);
        size.jump(box.width);
      } else {
        // Solo un envión rebota; elegir una columna llega y se queda.
        animateSingleValue(center, to, velocity === undefined ? springs.standard : { ...springs.fling, velocity });
        animateSingleValue(size, box.width, springs.standard);
      }
      animateSingleValue(open, 1, reduced ? { duration: 0 } : springs.quick);
    },
    [center, size, open, reduced],
  );

  const ids = columns.map(({ id }) => id).join();
  const measure = useCallback(() => {
    const list = listRef.current;
    const band = pathRef.current?.ownerSVGElement?.parentElement?.getBoundingClientRect();
    if (!list || !band) return false;
    const rails = [...list.querySelectorAll<HTMLElement>("[data-column]")];
    const boxes = rails.map((rail) => {
      const { left, width } = rail.getBoundingClientRect();
      return { left: left - band.left, width };
    });
    const next: Geometry = {
      boxes,
      width: band.width,
      start: list.getBoundingClientRect().left - band.left,
      name: (rails[0]?.nextElementSibling as HTMLElement | null)?.offsetHeight ?? 0,
      rail: rails[0]?.offsetHeight ?? 0,
    };
    if (sameGeometry(geometry.current, next)) return false;
    geometry.current = next;
    return true;
  }, []);

  // Si cambió el tamaño, el piso ya está donde va: solo viaja cuando se elige otra.
  const place = useCallback(() => {
    if (!measure()) return;
    const index = goal.current === null ? -1 : ids.split(",").indexOf(goal.current);
    const box = geometry.current!.boxes[index];
    if (box && !drag.current?.scrubbing) {
      center.jump(box.left + box.width / 2);
      size.jump(box.width);
    }
    draw();
  }, [measure, draw, center, size, ids]);

  useLayoutEffect(() => {
    const schedule = () => frame.render(draw);
    const stops = [center, size, open].map((value) => value.on("change", schedule));
    return () => {
      for (const stop of stops) stop();
      cancelFrame(draw);
    };
  }, [draw, center, size, open]);

  useLayoutEffect(() => {
    place();
    const observer = new ResizeObserver(place);
    if (listRef.current) observer.observe(listRef.current);
    return () => observer.disconnect();
  }, [place]);

  useLayoutEffect(() => {
    if (goal.current === selected) return;
    const first = goal.current === null && open.get() === 0;
    goal.current = selected;
    if (selected === null) {
      animateSingleValue(open, 0, reduced ? { duration: 0 } : springs.quick);
      return;
    }
    glide(ids.split(",").indexOf(selected));
    if (first) {
      open.jump(1);
      draw();
    }
  }, [selected, ids, glide, open, draw, reduced]);

  // Arrastrándolo, el centro es el del puntero más lo que le falta para alcanzarlo.
  const follow = useCallback(() => {
    if (drag.current?.scrubbing) center.set(drag.current.center + lag.get());
  }, [center, lag]);
  useEffect(() => lag.on("change", follow), [lag, follow]);

  /** Elige una columna sin mover el piso: ya lo lleva la mano. */
  function choose(index: number) {
    const { id } = columns[index]!;
    if (goal.current === id) return;
    goal.current = id;
    onSelect(id, true);
  }

  function finish(index: number, velocity?: number) {
    drag.current = null;
    lag.stop();
    setPressed(null);
    // Aunque ya sea esta: avisa que se soltó.
    goal.current = columns[index]!.id;
    onSelect(goal.current, false);
    glide(index, velocity);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[index]?.focus({ preventScroll: true });
  }

  const local = (event: PointerEvent) => event.clientX - (pathRef.current?.ownerSVGElement?.parentElement?.getBoundingClientRect().left ?? 0);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || !event.isPrimary || event.ctrlKey) return;
    const id = (event.target as Element).closest('[role="tab"]')?.querySelector<HTMLElement>("[data-column]")?.dataset.column;
    const index = columns.findIndex((column) => column.id === id);
    const box = geometry.current?.boxes[index];
    if (!id || !box) return;
    // La captura se pide recién al arrastrar: antes le sacaría el toque a la pestaña. Hasta entonces se puede soltar afuera.
    window.addEventListener("pointerup", releaseOutside, { once: true });
    const x = local(event);
    drag.current = {
      pointer: event.pointerId, index, grab: x - (box.left + box.width / 2), x, y: event.clientY,
      samples: [{ x, t: event.timeStamp }], scrubbing: false, center: 0,
    };
    setPressed(id);
  }

  function releaseOutside() {
    if (!drag.current || drag.current.scrubbing) return;
    drag.current = null;
    setPressed(null);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const now = drag.current;
    const at = geometry.current;
    if (!now || !at || event.pointerId !== now.pointer) return;
    const x = local(event);
    now.samples.push({ x, t: event.timeStamp });
    if (now.samples.length > 12) now.samples.shift();
    if (!now.scrubbing) {
      if (gestureIntent(x - now.x, event.clientY - now.y, 6) !== "axis") return;
      event.currentTarget.setPointerCapture(event.pointerId);
      now.scrubbing = true;
      now.center = scrubCenter(at.boxes, x - now.grab);
      const hidden = open.get() < 0.01;
      const velocity = center.getVelocity();
      center.stop();
      lag.jump(hidden || reduced ? 0 : center.get() - now.center);
      if (hidden) {
        size.jump(at.boxes[now.index]!.width);
        animateSingleValue(open, 1, springs.quick);
      }
      animateSingleValue(lag, 0, { ...springs.quick, velocity });
      setPressed(null);
    }
    now.center = scrubCenter(at.boxes, x - now.grab);
    follow();
    const index = nearestColumn(at.boxes, now.center, 0);
    if (columns[index]!.id !== goal.current) {
      // Lo de abajo cambia mientras se arrastra, no recién al soltar.
      choose(index);
      animateSingleValue(size, at.boxes[index]!.width, springs.standard);
    }
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    const now = drag.current;
    if (!now || event.pointerId !== now.pointer) return;
    if (!now.scrubbing) return;
    const { boxes } = geometry.current!;
    const x = local(event);
    // Más allá de los bordes venía resistiendo: vuelve sin envión.
    const inside = scrubCenter(boxes, x - now.grab) === x - now.grab;
    const velocity = inside ? releaseVelocity(now.samples, event.timeStamp) : 0;
    finish(nearestColumn(boxes, now.center, velocity), velocity);
  }

  /** El navegador se quedó con el gesto (un scroll) o se perdió el puntero: vuelve a la elegida. */
  function onPointerCancel(event: PointerEvent<HTMLDivElement>) {
    const now = drag.current;
    if (!now || event.pointerId !== now.pointer) return;
    const index = columns.findIndex(({ id }) => id === selected);
    if (now.scrubbing && index >= 0) return finish(index);
    drag.current = null;
    setPressed(null);
  }

  return {
    listRef, pathRef, trackRef, pressed,
    handlers: {
      onPointerDown, onPointerMove, onPointerUp, onPointerCancel,
      // La que pierde la pestaña al empezar a arrastrar con el dedo no cuenta: la tiene la lista.
      onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => {
        if (event.target === event.currentTarget) onPointerCancel(event);
      },
    },
  };
}
