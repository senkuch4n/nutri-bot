"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import Image from "next/image";
import { Calculator } from "lucide-react";
import { AnimatePresence, animateSingleValue, m, useMotionValue, useReducedMotionConfig, useTransform, type MotionValue } from "motion/react";
import { BrandSurface } from "@/components/brand-surface";
import { cn } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import { recipePhotoUrl } from "@/lib/recipe-view";
import { COLORS } from "../alimentos/food-facts";
import { BARS, BAR_NAMES, barAt, shareText, stepBar } from "./bar-selection";
import { barHeight, energyShares, type MacroName } from "./energy-bars";
import type { RecipeReadingView } from "./recipe-reading";
import { isShortcut } from "./held-press";
import { barSpring } from "./recipes-motion";
import { Swap } from "./swap";

const MACROS = BARS.map((key) => [key, BAR_NAMES[key].full, BAR_NAMES[key].short] as const);

/** Cuánto se queda lo elegido con el dedo después de levantarlo: lo que se tarda en leerlo. */
const LINGER_MS = 1800;
/** Un dedo que en seguida empieza a scrollear no eligió ninguna barra. */
const TOUCH_MS = 70;
/** Lo que dura el empujón de la nube al cambiar de receta. */
const SURGE_MS = 240;

const grams = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

const barClass =
  "relative block overflow-hidden more-contrast:outline more-contrast:outline-1 more-contrast:-outline-offset-1 more-contrast:outline-input forced-colors:border";

const MARK = {
  row: { gap: "gap-[0.1875rem]", corner: "rounded-[0.25rem]", photo: "rounded-[0.625rem]" },
  card: { gap: "gap-1.5", corner: "rounded-[0.625rem]", photo: "rounded-[1rem]" },
  large: { gap: "gap-2", corner: "rounded-[0.875rem]", photo: "rounded-[1.25rem]" },
} as const;

/** El dibujo del estante: las mismas tres barras del panel, chicas y quietas, o la foto. Sin rendimiento no hay nada que dibujar. */
export function RecipeMark({ recipe, size, intro = null, className }: {
  recipe: Pick<RecipeReadingView, "photoUrl" | "perPortion">;
  size: keyof typeof MARK;
  /** Su turno en la ola de la llegada; null si no se está llegando. */
  intro?: number | null;
  className?: string;
}) {
  const { gap, corner, photo } = MARK[size];
  if (recipe.photoUrl) {
    return (
      <span className={cn("relative block shrink-0 overflow-hidden bg-secondary", photo, className)}>
        <Image src={recipe.photoUrl} alt="" fill unoptimized sizes="16rem" className="object-cover" />
      </span>
    );
  }
  if (!recipe.perPortion) return null;
  const shares = energyShares(recipe.perPortion);
  return (
    <span aria-hidden className={cn("flex shrink-0", gap, className)}>
      {MACROS.map(([key], i) => (
        <span key={key} data-capsule className={cn(barClass, corner, "flex-1 bg-[oklch(0.48_0.11_var(--brand-hue)/0.08)]")}>
          <span
            className={cn("recipe-mark absolute inset-x-0 bottom-0 [forced-color-adjust:none]", intro !== null && "recipe-mark-enter", corner)}
            style={{ height: `${barHeight(shares[key])}%`, background: COLORS[key], "--wave": intro ?? 0, "--bar": i } as CSSProperties}
          />
        </span>
      ))}
    </span>
  );
}

/** Lo que dibuja el panel. La que se está creando todavía no es una receta de la biblioteca. */
type PanelRecipe = Pick<RecipeReadingView, "id" | "name" | "perPortion" | "photoUrl" | "photoId">;

/** La receta que se está creando (recipe-composer.tsx): el mismo número y las mismas barras. Lo de arriba lo pone el modal, que lo mueve. */
export interface PanelCompose {
  /** El alto con el que se acomoda, dónde empieza lo de abajo del nombre y el margen. */
  height: MotionValue<number>;
  top: MotionValue<number>;
  pad: MotionValue<number>;
  /** De 0 a 1: se va antes de que la tarjeta se achique hasta el botón. */
  shown: MotionValue<number>;
  /** Hay poco alto: el número se achica para que las barras se lean. */
  low: boolean;
  /** Todavía no hay nada que contar. */
  awake: boolean;
  /** El número es del alimento, no de la receta. */
  guess: boolean;
  /** Sobre la foto. */
  onPhoto: ReactNode;
  /** Debajo del número. */
  caption: string;
}
/** Todavía no hay nada que dibujar: los rieles, vacíos. */
export const NOTHING = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };

/**
 * El panel verde: la receta destacada en la biblioteca y la elegida al abrirla. Es siempre el mismo, en el mismo lugar y con el
 * mismo tamaño; cuando cambia la receta solo cambia lo que dice, desde lo que se ve en ese momento.
 */
export function RecipePanel({
  recipe,
  label,
  open,
  intro = false,
  action,
  compose,
  inert = false,
  className,
}: {
  /** null: la búsqueda no encontró ninguna. */
  recipe: PanelRecipe | null;
  label: string | null;
  /** La receta está abierta: la nube se agranda apenas y los textos llegan desde abajo; al volver, desde arriba. */
  open: boolean;
  /** Recién se entra a la pantalla: el panel llega y las barras se llenan una vez. */
  intro?: boolean;
  action?: ReactNode;
  compose?: PanelCompose;
  /** Está fuera de la vista (en el celular, detrás de la receta). */
  inert?: boolean;
  className?: string;
}) {
  const macros = recipe?.perPortion ?? null;
  // Mientras el dibujo se funde sigue diciendo lo último que dijo.
  const [drawn, setDrawn] = useState({ macros, of: recipe?.id ?? "" });
  if (recipe && macros && (drawn.macros !== macros || drawn.of !== recipe.id)) setDrawn({ macros, of: recipe.id });
  // Si al llegar no había nada que dibujar, las barras aparecen con un fundido, como todo lo que cambia.
  const [drawnFirst] = useState(macros !== null);
  const last = compose ? (macros ?? NOTHING) : drawn.macros;
  const shares = last ? energyShares(last) : null;
  // Al crearla, las kcal cambian con cada cifra que se escribe: hasta tres, que miden igual, ruedan.
  const digits = Math.max(compose ? 3 : 1, String(Math.round(macros?.kcal ?? 0)).length);
  const from = [0, open ? 10 : -10] as const;
  const photo = recipe?.photoUrl ?? null;
  const fullPhoto = recipe?.photoId ? recipePhotoUrl(recipe.photoId, "panel", "full") : null;

  // Recorrer las barras: el número grande pasa a decir qué parte de la energía es, y al soltar vuelve a las kcal.
  const [touched, setPicked] = useState<MacroName | null>(null);
  // Sin las barras no llega lo que la soltaría (salir, levantar el dedo, perder el foco): se suelta acá.
  const picked = macros && !photo ? touched : null;
  if (touched !== picked) setPicked(picked);
  const timer = useRef(0);
  /** La barra que está bajo el dedo antes de que cuente como elegida. */
  const aimed = useRef<MacroName | null>(null);
  const pick = (part: MacroName | null, after = 0) => {
    window.clearTimeout(timer.current);
    if (after > 0) timer.current = window.setTimeout(() => setPicked(part), after);
    else setPicked(part);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const under = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return barAt(e.clientX - box.left, box.width);
  };

  // Al llegar, las kcal suben desde cero junto con las barras. Si la página ya se estaba leyendo cuando cargó todo, quedan quietas.
  const [count, setCount] = useState<"quieto" | "cero" | "sube">("quieto");
  const number = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionConfig();
  useLayoutEffect(() => {
    const started = Number(number.current?.getAnimations()[0]?.currentTime ?? Infinity);
    if (!intro || reduced || started > 200) return;
    setCount("cero");
    const frame = requestAnimationFrame(() => setCount("sube"));
    return () => {
      cancelAnimationFrame(frame);
      setCount("quieto");
    };
    // Solo al llegar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La nube da un solo empujón cuando el panel pasa a ser otra receta.
  const [surge, setSurge] = useState(false);
  const surged = useRef(recipe?.id);
  useEffect(() => {
    if (surged.current === recipe?.id) return;
    surged.current = recipe?.id;
    setSurge(true);
    const end = window.setTimeout(() => setSurge(false), SURGE_MS);
    return () => window.clearTimeout(end);
  }, [recipe?.id]);

  return (
    <BrandSurface
      swell={surge && !reduced ? 1.5 : open ? 1.18 : 1}
      className={cn("recipe-panel rounded-[1.75rem] more-contrast:border more-contrast:border-input", intro && "recipe-panel-enter", className)}
      style={{ "--lean": picked ? BARS.indexOf(picked) - 1 : 0 } as CSSProperties}
    >
      <m.div
        data-panel
        inert={inert || compose?.awake === false}
        style={compose && { opacity: compose.shown, height: compose.height, paddingTop: compose.top, paddingInline: compose.pad, paddingBottom: compose.pad }}
        className={cn("flex flex-col", compose ? "[&>*]:transition-opacity [&>*]:duration-fade" : "h-full p-5 md:p-6", compose?.awake === false && "[&>*]:opacity-0")}
      >
        {compose ? null : (
          <>
            <Swap id={label} className="h-8 shrink-0">
              <p className="inline-flex h-8 items-center rounded-full bg-white/75 px-3.5 text-callout font-medium more-contrast:bg-white">{label}</p>
            </Swap>
            <div className="mt-4 shrink-0 [container-type:inline-size]">
              {/* El lugar del nombre es fijo: con uno más corto o más largo, lo de abajo no se corre. */}
              <Swap id={recipe?.id ?? "ninguna"} from={from} className="h-[20.5cqi]">
                <h2 className={cn("text-balance break-words font-medium tracking-[-0.022em]", nameSize(recipe?.name.length ?? 0))}>
                  {recipe?.name ?? "Ninguna coincide"}
                </h2>
                {recipe ? null : <p className="mt-1.5 text-callout text-foreground/75">Probá con otra palabra o con menos filtros.</p>}
              </Swap>
            </div>
          </>
        )}
        <div className={cn("flex shrink-0 items-end justify-between gap-3", !compose ? "mt-4 md:mt-auto md:pt-4" : compose.low ? "mt-auto" : "mt-auto pt-4")}>
          {/* Otra cantidad de cifras es otro tamaño: se funde en lugar de rodar, y al lado del botón siempre entra. */}
          <Swap
            id={recipe === null ? null : macros ? `kcal ${digits}` : "falta"}
            className={cn("min-w-0 flex-1 [container-type:inline-size]", compose?.low ? "h-16" : "h-[5.5rem] xl:h-[6.75rem]")}
            itemClassName="self-end"
          >
            {macros && recipe ? (
              <div data-number>
                <span className={cn("-ml-[0.04em] block font-medium tracking-[-0.05em] tabular-nums transition-colors duration-fade", compose?.low ? "text-[2.75rem]" : kcalSize(digits), "leading-none", compose?.guess && "text-foreground/75")}>
                  <span ref={number} className={intro ? "home-fade" : undefined}>
                    <PanelNumber value={count === "cero" ? 0 : picked && shares ? shares[picked] : macros.kcal} format={whole} quick={picked !== null} max={picked ? 100 : undefined} still={count === "cero"} />
                  </span>
                </span>{" "}
                <Swap id={picked ? "parte" : "kcal"} className="whitespace-nowrap text-callout text-foreground/75">
                  {picked ? (
                    <div className="flex">
                      % de la energía
                      {/* Al lado del botón, en los paneles angostos, alcanza con esto: la barra elegida dice de qué. */}
                      <span className="hidden whitespace-pre [@container_(min-width:14.25rem)]:inline"> viene de </span>
                      <Swap id={picked} from={[0, 6]} className="hidden [@container_(min-width:14.25rem)]:grid">
                        {BAR_NAMES[picked].short.toLowerCase()}
                      </Swap>
                    </div>
                  ) : (
                    (compose?.caption ?? "kcal por porción")
                  )}
                </Swap>
              </div>
            ) : (
              <p className="text-pretty text-title-3 font-medium">Falta cuántas porciones rinde.</p>
            )}
          </Swap>
          {action}
        </div>
        <div className={cn("relative", compose ? "h-auto min-h-0 flex-[0_1_20.5rem]" : "h-52 md:h-auto md:min-h-0 md:flex-[0_1_20.5rem]", compose?.low ? "mt-7" : "mt-8")}>
          {/* Lo que dicen las barras y los gramos, una sola vez y sin depender del dibujo. */}
          {macros && shares ? (
            <dl className="sr-only">
              {MACROS.map(([key, name]) => (
                <div key={key}>
                  <dt>{name}</dt>
                  <dd>
                    {grams.format(macros[key])} g, {Math.round(shares[key])} % de la energía
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
          {last && shares ? (
            <m.div
              aria-hidden
              data-capsules
              className="grid h-full grid-cols-3 grid-rows-[minmax(0,1fr)_auto] gap-x-2.5 gap-y-2"
              initial={drawnFirst ? false : { opacity: 0 }}
              animate={{ opacity: (macros || compose) && !photo ? 1 : 0 }}
              transition={fades.scrim}
            >
              {MACROS.map(([key], i) => (
                <Bar key={key} height={barHeight(shares[key])} color={COLORS[key]} intro={intro} index={i} open={open} state={picked === null ? "calm" : picked === key ? "picked" : "aside"}>
                  <span className={cn("transition-opacity duration-fade", !macros && "opacity-0")}>
                    <PanelNumber value={last[key]} format={grams} /> g
                  </span>
                </Bar>
              ))}
              {MACROS.map(([key, name, short]) => (
                <span key={key} className={cn("truncate text-center text-subheadline transition-colors duration-hover", picked === key ? "text-foreground" : "text-foreground/75")}>
                  <span className={cn(short !== name && "hidden xl:inline")}>{name}</span>
                  {short !== name ? <span className="xl:hidden">{short}</span> : null}
                </span>
              ))}
            </m.div>
          ) : null}
          {macros && shares && !photo ? (
            // Encima del dibujo, para el puntero, el dedo y las flechas. El dedo que va en vertical scrollea la página.
            <div
              role="slider"
              tabIndex={0}
              aria-label="Macros de la porción"
              aria-valuemin={1}
              aria-valuemax={3}
              aria-valuenow={BARS.indexOf(picked ?? "protein") + 1}
              aria-valuetext={shareText(picked ?? "protein", macros[picked ?? "protein"], shares[picked ?? "protein"])}
              data-bars
              className="absolute -inset-x-1 inset-y-0 cursor-default touch-pan-y select-none rounded-[1.25rem] [-webkit-touch-callout:none] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              onPointerDown={(e) => {
                if (e.pointerType === "mouse") return;
                aimed.current = under(e);
                window.clearTimeout(timer.current);
                timer.current = window.setTimeout(() => setPicked(aimed.current), TOUCH_MS);
              }}
              onPointerMove={(e) => {
                const part = under(e);
                aimed.current = part;
                if (e.pointerType === "mouse" || touched !== null) {
                  if (part !== touched) pick(part);
                }
              }}
              onPointerUp={(e) => {
                if (e.pointerType === "mouse") return;
                pick(under(e));
                pick(null, LINGER_MS);
              }}
              onPointerCancel={() => pick(null)}
              onPointerLeave={(e) => {
                if (e.pointerType === "mouse") pick(null);
              }}
              onFocus={(e) => {
                if (e.currentTarget.matches(":focus-visible")) pick("protein");
              }}
              onBlur={() => pick(null)}
              onKeyDown={(e) => {
                const next = isShortcut(e) ? null : stepBar(touched, e.key);
                if (!next) return;
                e.preventDefault();
                pick(next);
              }}
            />
          ) : null}
          <AnimatePresence initial={false}>
            {recipe && !macros && !photo && !compose ? (
              <m.div
                key="falta"
                className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-balance rounded-[1.25rem] bg-white/50 p-6 text-center text-callout text-foreground/75"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fades.scrim}
              >
                <span className="grid size-14 shrink-0 place-items-center rounded-full bg-white/75 text-[var(--brand)]">
                  <Calculator className="size-6" strokeWidth={1.5} aria-hidden />
                </span>
                Con ese dato se calculan las kcal y los macros.
              </m.div>
            ) : null}
            {photo ? (
              <m.div
                key={photo}
                aria-hidden
                className="absolute inset-0 flex flex-col gap-3"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fades.scrim}
              >
                <span className="relative block min-h-0 flex-1 overflow-hidden rounded-[1.25rem] bg-secondary">
                  <Image src={photo} alt="" fill unoptimized sizes="25rem" className="object-cover" />
                  {fullPhoto ? <Image src={fullPhoto} alt="" fill unoptimized sizes="25rem" className="object-cover" /> : null}
                </span>
                {macros ? (
                  <span className="grid shrink-0 grid-cols-3 gap-x-2.5">
                    {MACROS.map(([key, name, short]) => (
                      <span key={key} className="min-w-0">
                        <span className="flex items-center gap-1.5 text-footnote text-foreground/75">
                          <span className="size-2 shrink-0 rounded-full [forced-color-adjust:none]" style={{ background: COLORS[key] }} />
                          <span className={cn(short !== name && "hidden xl:inline")}>{name}</span>
                          {short !== name ? <span className="xl:hidden">{short}</span> : null}
                        </span>
                        <span className="mt-0.5 block whitespace-nowrap text-title-3 font-medium tabular-nums">{grams.format(macros[key])} g</span>
                      </span>
                    ))}
                  </span>
                ) : null}
              </m.div>
            ) : null}
          </AnimatePresence>
          {compose?.onPhoto}
        </div>
      </m.div>
    </BrandSurface>
  );
}

/** Siempre entra completo en el mismo alto: en dos renglones y, si es muy largo, en más con letra más chica. */
export function nameSize(length: number): string {
  if (length <= 44) return "text-[8.8cqi] leading-[1.14]";
  if (length <= 80) return "text-[6cqi] leading-[1.12]";
  return "text-[4.6cqi] leading-[1.1]";
}

/** El número más grande que entra en su lugar, según cuántas cifras tiene (desde cuatro, con el punto de los miles). */
function kcalSize(digits: number): string {
  if (digits <= 3) return "text-[min(4.25rem,57cqi)] xl:text-[min(5.5rem,57cqi)]";
  if (digits === 4) return "text-[min(4.25rem,39cqi)] xl:text-[min(5.5rem,39cqi)]";
  return "text-[min(4.25rem,31cqi)] xl:text-[min(5.5rem,31cqi)]";
}

/** Números sin decimales, con el punto de los miles. */
export const whole = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/**
 * Los números del panel. Como AnimatedNumber, con dos diferencias: al recorrer las barras llega antes, porque sigue a la mano, y
 * escribe sobre el mismo nodo de texto. Reemplazarlo en cada cuadro despierta las reglas `:root:has()` de la app, que vuelven a
 * calcular el estilo de toda la página: con una biblioteca grande se nota.
 */
export function PanelNumber({
  value,
  format,
  quick = false,
  still = false,
  max = Infinity,
}: {
  value: number;
  format: Intl.NumberFormat;
  quick?: boolean;
  still?: boolean;
  /** Con lo que dice al lado, más que esto no existe: al pasar de las kcal a un porcentaje arranca de acá. */
  max?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotionConfig();
  const shown = useMotionValue(value);
  // React escribe solo el primer texto; después lo hace el resorte, directo en el DOM.
  const [first] = useState(() => format.format(value));
  useLayoutEffect(
    () =>
      shown.on("change", (v) => {
        const text = ref.current?.firstChild;
        const next = format.format(v);
        if (text && text.nodeValue !== next) text.nodeValue = next;
      }),
    [shown, format],
  );
  useLayoutEffect(() => {
    if (shown.get() > max) shown.jump(max);
    if (reduced || still) shown.jump(value);
    else if (shown.get() !== value || shown.isAnimating()) animateSingleValue(shown, value, quick ? springs.quick : springs.standard);
    // Lo demás solo decide cómo se llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, shown]);
  return <span ref={ref}>{first}</span>;
}

/** Una barra del panel. El relleno baja lo que falta y el riel lo recorta, así la punta no se deforma; los gramos van sobre el relleno. */
function Bar({
  height,
  color,
  intro,
  index,
  open,
  state,
  children,
}: {
  height: number;
  color: string;
  intro: boolean;
  index: number;
  open: boolean;
  /** Al recorrerlas, la elegida se levanta y las otras se corren a un costado de la atención. */
  state: "calm" | "picked" | "aside";
  children: ReactNode;
}) {
  const reduced = useReducedMotionConfig();
  const shown = useMotionValue(height);
  // El resorte se pasa apenas de largo, pero nunca del riel.
  const transform = useTransform(shown, (percent) => `translateY(${100 - Math.min(100, Math.max(0, percent))}%)`);
  // Con poco relleno la punta es más chata: con la redondez entera quedaría en pico.
  const borderRadius = useTransform(shown, (percent) => `min(1.25rem, ${Math.max(0, percent) / 2}cqh)`);
  useLayoutEffect(() => {
    if (reduced) shown.jump(height);
    else if (shown.get() !== height || shown.isAnimating()) animateSingleValue(shown, height, barSpring(index, open));
    // Lo demás solo decide cómo se llega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [height, shown]);
  const entrance = { "--rise": `${height}%`, "--i": index } as CSSProperties;
  return (
    <m.span
      className="relative block origin-bottom"
      initial={false}
      animate={{ scale: reduced ? 1 : state === "picked" ? 1.035 : state === "aside" ? 0.97 : 1 }}
      transition={springs.toggle}
    >
      <m.span
        data-capsule
        initial={false}
        animate={{ opacity: state === "aside" ? 0.5 : 1 }}
        transition={springs.toggle}
        className={cn(barClass, "size-full rounded-[1.25rem] bg-white/50 [container-type:size]")}
      >
        <span className={cn("absolute inset-0", intro && "recipe-bar-enter")} style={entrance}>
          <m.span data-fill className="absolute inset-0 [forced-color-adjust:none]" style={{ transform, borderRadius, background: color }} />
        </span>
      </m.span>
      {/* Fuera del riel, que recorta: con la barra llena, los gramos quedan arriba de ella. */}
      <m.span
        className={cn("absolute inset-0 transition-colors duration-hover", state === "aside" && "text-foreground/75")}
        style={{ transform }}
      >
        <span className={cn("absolute inset-0", intro && "recipe-bar-enter recipe-grams-enter")} style={entrance}>
          <span className="absolute inset-x-0 bottom-full whitespace-nowrap pb-1 text-center text-body-lg font-medium tabular-nums xl:text-title-3 xl:font-medium">{children}</span>
        </span>
      </m.span>
    </m.span>
  );
}
