"use client";

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject, type SyntheticEvent } from "react";
import { X } from "lucide-react";
import { m, useMotionTemplate, useMotionValueEvent, useTransform } from "motion/react";
import { RECIPE_TYPE_LABELS } from "@nutri-bot/core";
import { SegmentedControl, type SegmentedOption } from "@/components/segmented-control";
import { Button, FormError, cn } from "@/components/ui";
import { useTabbing } from "./focus-ring";
import { readRow } from "./ingredient-line";
import { IngredientSearch, type PickedIngredient } from "./ingredient-search";
import { NAME_WIDTH, PILL_TEXT, composerWidths, isLow } from "./recipe-composer-frame";
import { LivePanel, LiveStrip, PhotoButton, PhotoError, PhotoFile, RecipeName, glassButton, inside } from "./recipe-composer-panel";
import { ADD, Extras, FIRST, Ingredients, Kind, Portion, Portions, Preparation, Problem, type ComposerProps } from "./recipe-composer-parts";
import { ComposerStageContext, createComposerStage, useComposerView, type ComposerStage } from "./recipe-composer-stage";

type Part = "ingredientes" | "preparacion" | "detalles";
const PARTS: { value: Part; label: string }[] = [
  { value: "ingredientes", label: "Ingredientes" },
  { value: "preparacion", label: "Preparación" },
  { value: "detalles", label: "Detalles" },
];

/** Lo que falta, dicho corto, en el orden en que se carga. */
const ASK: Record<string, string> = {
  name: "Falta el nombre",
  ingredients: "Falta al menos un ingrediente",
  yieldPortions: "Falta cuánto rinde",
  portionHousehold: "Falta decir cuánto es una porción",
  type: "Falta elegir qué es",
  moments: "Falta elegir cuándo se come",
};
const ORDER = ["name", "ingredients", "ingredient", "yieldPortions", "portionHousehold", "portionGrams", "type", "moments"];
const orderOf = (field: string) => ORDER.indexOf(field.split(":")[0]!);
const partOf = (field: string): Part | null =>
  field === "name" ? null : /^(ingredient|yield)/.test(field) ? "ingredientes" : "detalles";

/** Lo que se tarda en leer que el alimento quedó elegido, y en ver que se fue el último. */
const SETTLE_MS = 100;
const EMPTY_MS = 90;
/** Con foto, el alto con el que la tarjeta la deja ver aunque haya pocos ingredientes. */
const WITH_PHOTO = 680;
/** Desde acá el lado blanco ya está en su lugar y el panel cobra vida. */
const AWAKE = 0.7;

const over = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));
const seen = (v: number) => (v < 0.01 ? "hidden" : "visible");

/**
 * Una receta mientras se la escribe. La que ya está guardada se abre entera; una nueva empieza como una tarjeta verde que pregunta el nombre y el primer ingrediente; con él, el lado blanco sale de
 * atrás y el panel empieza a contar. Las piezas están en recipe-composer-panel.tsx y recipe-composer-parts.tsx, los datos y el guardado
 * en recipe-form.tsx, y las medidas y el movimiento en recipe-composer-frame.ts y recipe-composer-stage.ts.
 */
export function RecipeComposer(p: ComposerProps) {
  const [alone] = useState(createComposerStage);
  const stage = useContext(ComposerStageContext) ?? alone;
  const { pose } = stage;
  const view = useComposerView();
  const { phone } = view;
  const low = isLow(view);
  const { side: sideWidth } = composerWidths(view);
  const root = useRef<HTMLFormElement>(null);
  useTabbing(root);

  const [part, setPart] = useState<Part>("ingredientes");
  const grown = p.rows.length > 0;
  // Una guardada puede aparecer con el lado blanco ya en su lugar (la hoja del celular, o con movimiento reducido).
  const [awake, setAwake] = useState(() => grown && pose.side.get() > AWAKE);
  const last = p.rows[p.rows.length - 1];
  const food = last?.foodId ? (p.catalog.get(last.foodId) ?? null) : null;

  // ── De la pregunta al lado blanco, y de vuelta si se saca el último ──
  const was = useRef(grown);
  useLayoutEffect(() => {
    if (was.current === grown) return;
    was.current = grown;
    stage.hold();
    if (!grown) setAwake(false);
    const change = () => {
      stage.show(grown ? "full" : "card");
      // Si el lado blanco no llegó a moverse (se sacó el último y enseguida se sumó otro), nadie más avisa que ya está.
      if (grown && pose.side.get() > AWAKE) setAwake(true);
    };
    const timer = window.setTimeout(change, stage.reduced ? 0 : grown ? SETTLE_MS : EMPTY_MS);
    return () => window.clearTimeout(timer);
  }, [grown, stage, pose]);
  useMotionValueEvent(pose.side, "change", (v) => {
    if (was.current && v > AWAKE) setAwake(true);
  });

  // Mientras todavía es botón, al nacer o al irse, dice lo que dice el botón.
  const [asButton, setAsButton] = useState(() => pose.ink.get() > 0.02);
  useMotionValueEvent(pose.ink, "change", (v) => setAsButton(v > 0.02));

  // ── Ir a un campo: primero se abre su parte ──
  const goTo = useCallback(
    (id: string) => {
      const target = id === ADD && !was.current ? FIRST : id;
      const box = document.getElementById(target);
      const inPart = box?.closest<HTMLElement>("[data-part]")?.dataset.part as Part | undefined;
      const focus = () => {
        const field = box?.matches("input, textarea, button") ? box : box?.querySelector<HTMLElement>("button, input, textarea");
        field?.focus({ preventScroll: true });
        field?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      };
      if (inPart) setPart(inPart);
      // Una parte cerrada no recibe el foco hasta el cuadro siguiente.
      if (inPart && box?.closest("[inert]")) requestAnimationFrame(focus);
      else focus();
    },
    [],
  );
  const { goToRef } = p;
  useLayoutEffect(() => {
    goToRef.current = goTo;
  }, [goToRef, goTo]);

  // ── Guardar ──
  const missing = [...p.missing].sort((a, b) => orderOf(a.field) - orderOf(b.field));
  const problem = p.issues.find((issue) => !missing.some((m) => m.target === issue.target));
  const first = missing[0];
  const why = problem ?? (first && { target: first.target, message: ASK[first.field] ?? askIngredient(first.field, p) ?? first.message });
  const submit = (e: FormEvent) => {
    p.onSubmit(e);
    if (first) goTo(first.target);
  };

  // ── Lo que se mide ──
  const nameBox = useMeasured((el) => stage.measure({ name: el.offsetHeight }));
  const pill = useMeasured<HTMLSpanElement>((el) => stage.measure({ pill: el.offsetWidth + PILL_TEXT * 2 }));
  const onList = useCallback((height: number) => stage.measure({ list: height }), [stage]);
  /** Al cambiar de parte solo crece: volver a la anterior no mueve nada. */
  // Lo que mide avisa desde afuera de React: lee siempre lo último.
  const pictured = useRef(false);
  pictured.current = p.photo.url !== null;
  const tallest = useRef({ rows: p.rows.length, width: sideWidth, height: 0 });
  const measureSide = useCallback(() => {
    const middle = root.current?.querySelector<HTMLElement>("[data-parts]");
    if (!middle) return;
    // Las pestañas y el pie, más lo que mide la parte abierta.
    const around = [...middle.parentElement!.children].reduce((sum, el) => sum + (el === middle ? 0 : (el as HTMLElement).offsetHeight), 0);
    const needs = [...middle.querySelectorAll<HTMLElement>("[data-part]")]
      .filter((el) => el.dataset.part === "ingredientes" || !el.inert)
      .map((el) => around + el.offsetTop + (el.firstElementChild as HTMLElement).offsetHeight);
    const now = tallest.current;
    now.height = Math.max(now.height, ...needs);
    stage.measure({ side: Math.max(now.height, pictured.current ? WITH_PHOTO : 0) });
  }, [stage]);
  useLayoutEffect(() => {
    const now = tallest.current;
    if (p.rows.length < now.rows || sideWidth !== now.width) now.height = 0;
    now.rows = p.rows.length;
    now.width = sideWidth;
    measureSide();
  }, [p.rows.length, part, sideWidth, p.photo.url, measureSide]);
  const parts = useMeasured(measureSide, "[data-part] > div");

  // Se empieza por el nombre, salvo que ya se esté en otro lado. Con el dedo no: abriría el teclado solo.
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    if (!grown && document.activeElement?.getAttribute("role") === "dialog") document.getElementById("recipe-name")?.focus({ preventScroll: true });
    // Solo al aparecer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editing = p.shelf !== null;
  const label = p.type && grown && !asButton ? RECIPE_TYPE_LABELS[p.type] : editing ? "Editar" : "Nueva receta";
  const Facts = phone ? LiveStrip : LivePanel;
  // Lo que se escribe va aparte de lo que cuenta: al cambiar de forma, esto último se cambia y lo escrito sigue siendo el mismo campo.
  const inPanel = (
    <>
      {/* De dónde se la arrastra en el celular. */}
      {phone ? (
        <div data-sheet-handle aria-hidden className="absolute inset-x-0 top-0 h-20 touch-none">
          <span className="absolute inset-x-0 top-2 mx-auto h-[5px] w-9 rounded-full bg-foreground/20" />
        </div>
      ) : null}
      <Pill stage={stage} label={label} textRef={pill} soft={editing} />
      <Tools stage={stage} grown={grown} phone={phone} {...p} />
      <m.div
        ref={nameBox}
        style={{ x: pose.pad, y: pose.ny, scale: pose.nk, opacity: useTransform(pose.on, (v) => over(v, 0.8, 0.96)), originX: 0, originY: 0, width: NAME_WIDTH }}
        className="absolute left-0 top-0 [container-type:inline-size]"
      >
        <RecipeName {...p} onEnter={() => (grown ? goTo(ADD) : goTo(FIRST))} />
        {!grown || phone ? (
          <div className="mt-2 empty:hidden">
            <PhotoError {...p} />
          </div>
        ) : null}
      </m.div>
      <CardField stage={stage} grown={grown} chosen={grown && last ? readRow(last, food).main : null} onList={onList} {...p} />
    </>
  );

  return (
    <form ref={root} onSubmit={submit} noValidate data-sheet={phone || undefined} data-low={low || undefined} className="recipe-composer absolute inset-0">
      <PhotoFile {...p} />
      {/* Va antes que el lado blanco, aunque se dibuja encima: se recorre en el orden en que se lee. */}
      <m.div
        style={{ x: pose.px, y: pose.py, width: pose.pw, height: pose.ph, borderRadius: pose.pr }}
        className="absolute left-0 top-0 z-[2] overflow-clip"
      >
        {/* Se lee antes que el número, aunque se dibuja encima. */}
        <div className="pointer-events-none absolute inset-0 z-[1] [&>*]:pointer-events-auto">{inPanel}</div>
        <Facts {...p} stage={stage} awake={awake} low={low} />
      </m.div>
      <Side stage={stage} grown={grown} phone={phone} width={sideWidth}>
        <div className="flex items-center gap-4 px-[var(--side-edge)] pt-[var(--side-top)]">
          <SegmentedControl
            aria-label="Partes de la receta"
            size="lg"
            fullWidth
            value={part}
            onValueChange={setPart}
            options={PARTS.map(({ value, label: text }): SegmentedOption<Part> => ({
              value,
              label: <PartLabel text={text} missing={missing.some((m) => partOf(m.field) === value)} />,
            }))}
            // El punto de lo que falta va al costado del texto, sin correrlo, y lo elegido pasa por debajo de los demás.
            className="max-w-[24rem] [&>button]:z-auto [&>button]:px-1 [[data-sheet]_&]:max-w-none [&_.truncate]:overflow-visible"
          />
          <button type="button" aria-label="Cerrar" onClick={p.onClose} className={cn(glassButton, "ml-auto shrink-0 bg-secondary hover:bg-fill-hover [[data-sheet]_&]:hidden")}>
            <X aria-hidden />
          </button>
        </div>
        <div ref={parts} data-parts className="relative min-h-0 flex-1" onFocus={showList} onChange={showList}>
          <div className="recipe-part absolute inset-x-[var(--side-edge)] top-[var(--search-top)] z-10" data-on={part === "ingredientes" || undefined} inert={part !== "ingredientes"}>
            <IngredientSearch id={ADD} label="Sumar un ingrediente" placeholder="Sumá otro ingrediente" waiting={p.waiting} onPick={p.onAdd} />
          </div>
          <PartBox name="ingredientes" on={part} className="top-[var(--rows-top)]">
            <Ingredients {...p} goTo={goTo} />
            <Portions {...p} />
          </PartBox>
          <PartBox name="preparacion" on={part} className="top-[var(--part-top)]">
            <Preparation {...p} />
          </PartBox>
          <PartBox name="detalles" on={part} className="top-[var(--part-top)]">
            <Portion {...p} />
            <Kind {...p} />
            <Extras {...p} />
            {p.printed ? <div className="recipe-printed mt-6">{p.printed}</div> : null}
            {p.shelf ? (
              <Button type="button" variant="secondary" className="mt-8 h-10 rounded-full px-4" onClick={p.shelf.onClick} loading={p.shelf.busy} disabled={p.pending}>
                {p.shelf.label}
              </Button>
            ) : null}
          </PartBox>
        </div>
        <div className="flex shrink-0 items-center justify-end gap-4 pb-[var(--side-bottom)] pl-[var(--side-x)] pr-[var(--side-edge)] pt-2">
          <div className="mr-auto min-w-0" aria-live="polite">
            {p.formError ? (
              <FormError message={p.formError} />
            ) : why ? (
              <button type="button" onClick={() => goTo(why.target)} className={cn("recipe-why", problem && "text-destructive")}>
                {why.message}
              </button>
            ) : null}
          </div>
          <Button type="submit" size="lg" className="rounded-full px-6 font-medium" loading={p.pending}>
            Guardar
          </Button>
        </div>
      </Side>
    </form>
  );
}

/** Un ingrediente al que le faltan los gramos, por su nombre. */
function askIngredient(field: string, p: ComposerProps): string | null {
  const row = p.rows.find((r) => field === `ingredient:${r.key}`);
  if (!row) return null;
  const { main } = readRow(row, row.foodId ? (p.catalog.get(row.foodId) ?? null) : null);
  if (!main) return "Falta decir cuál es un ingrediente";
  return row.grams.trim() === "" ? `Faltan los gramos de ${main.charAt(0).toLocaleLowerCase("es")}${main.slice(1)}` : null;
}

/** Con el campo contra el borde, la lista de alimentos quedaría tapada. */
function showList(e: SyntheticEvent) {
  const field = e.target as HTMLElement;
  if (field.getAttribute("role") === "combobox" && field.id !== ADD) requestAnimationFrame(() => field.scrollIntoView({ block: "nearest", behavior: "smooth" }));
}

/** Avisa cuánto mide algo al aparecer y cada vez que cambia. */
function useMeasured<T extends HTMLElement = HTMLDivElement>(report: (el: T) => void, inside?: string): RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    report(el);
    const watch = new ResizeObserver(() => report(el));
    for (const node of inside ? el.querySelectorAll(inside) : [el]) watch.observe(node);
    return () => watch.disconnect();
    // Lo que informa va siempre al mismo lugar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

/** El botón y la píldora de la tarjeta son un mismo objeto: cambia de tamaño, de lugar y de color. */
function Pill({ stage: { pose }, label, textRef, soft }: {
  stage: ComposerStage;
  label: string;
  textRef: RefObject<HTMLSpanElement | null>;
  /** El botón del que nace es el de «Editar»: verde claro y sin el signo más. */
  soft: boolean;
}) {
  // El color cambia mientras todavía es chico.
  const black = useTransform(pose.ink, (v) => over(v, 0.6, 0.82));
  // En el círculo del botón va en el medio.
  const plus = useTransform(pose.kw, (width) => Math.min(0, width / 2 - 24));
  const [first] = useState(label);
  return (
    <m.div
      aria-hidden
      data-soft={soft || undefined}
      style={{ x: pose.kx, y: pose.ky, width: pose.kw, height: pose.kh, "--ink": black } as never}
      className="recipe-pill absolute left-0 top-0 overflow-clip rounded-full text-callout font-medium"
    >
      <m.span hidden={soft} style={{ opacity: useTransform(pose.ink, (v) => over(v, 0.84, 1)), x: plus }} className="absolute left-4 top-1/2 -mt-2 text-background">
        <PlusGlyph />
      </m.span>
      <m.span style={{ x: pose.kt }} className="absolute inset-y-0 left-0 flex items-center whitespace-nowrap">
        <span ref={textRef}>
          <span key={label} className={label === first ? undefined : "home-fade"}>
            {label}
          </span>
        </span>
      </m.span>
    </m.div>
  );
}
function PlusGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14M12 5v14" />
    </svg>
  );
}

/** La foto y el cerrar. Con el lado blanco afuera, el cerrar pasa a ese lado y la foto queda sola en la esquina. */
function Tools({ stage: { pose }, grown, phone, ...p }: ComposerProps & { stage: ComposerStage; grown: boolean; phone: boolean }) {
  const ownAt = ([on = 0, card = 0]: number[]) => over(on, 0.8, 0.96) * (phone ? 1 : over(card, 0.86, 0.98));
  // Se corre a la esquina sin que se la vea pasar por encima del cerrar.
  const photoAt = ([on = 0, card = 0]: number[]) => over(on, 0.8, 0.96) * (phone ? 1 : card > 0.5 ? over(card, 0.86, 0.98) : 1 - over(card, 0.02, 0.2));
  const shares = [pose.on, pose.card];
  const y = useTransform(pose.ky, (v) => v - 2);
  const corner = (step: number) => ([pw = 0, pad = 0]: number[]) => pw - pad - 36 - step;
  const closeX = useTransform([pose.pw, pose.pad], corner(0));
  const photoX = useTransform([pose.pw, pose.pad, pose.card], ([pw = 0, pad = 0, card = 0]: number[]) => pw - pad - 36 - (phone || card > 0.5 ? 44 : 0));
  return (
    <>
      <m.div style={{ x: photoX, y, opacity: useTransform(shares, photoAt), visibility: useTransform(shares, (at: number[]) => seen(photoAt(at))) }} className="absolute left-0 top-0">
        <PhotoButton {...p} thumb={!grown || phone} />
      </m.div>
      <m.div inert={grown && !phone} style={{ x: closeX, y, opacity: useTransform(shares, ownAt), visibility: useTransform(shares, (at: number[]) => seen(ownAt(at))) }} className="absolute left-0 top-0">
        <button type="button" aria-label="Cerrar" onClick={p.onClose} className={glassButton}>
          <X aria-hidden />
        </button>
      </m.div>
    </>
  );
}

/** El campo del primer ingrediente: una superficie clara de la tarjeta, que se abre con lo que ofrece. */
function CardField({
  stage: { pose },
  grown,
  chosen,
  onList,
  ...p
}: ComposerProps & { stage: ComposerStage; grown: boolean; chosen: string | null; onList: (height: number) => void }) {
  const shownAt = ([on = 0, card = 0]: number[]) => over(on, 0.84, 0.98) * over(card, 0.86, 0.98);
  const opacity = useTransform([pose.on, pose.card], shownAt);
  const gone = useTransform([pose.on, pose.card], (at: number[]) => seen(shownAt(at)));
  const error = p.errorFor("ingredients");
  return (
    <m.div
      inert={grown}
      style={{
        x: pose.fx,
        y: pose.fy,
        width: useTransform([pose.pw, pose.fx], ([pw = 0, fx = 0]: number[]) => Math.max(0, pw - fx * 2)),
        height: pose.fh,
        opacity,
        // Al volver ya recibe el foco, aunque todavía no se lo vea: lo que se escribe no se pierde.
        visibility: grown ? gone : "visible",
        "--card-room": useMotionTemplate`${pose.lr}px`,
      } as never}
      className="recipe-first absolute left-0 top-0 overflow-clip rounded-2xl"
    >
      <IngredientSearch
        id={FIRST}
        place="card"
        label="Sumar un ingrediente"
        placeholder="Sumá el primer ingrediente"
        chosen={chosen}
        waiting={p.waiting}
        invalid={Boolean(error)}
        onPick={p.onAdd as (picked: PickedIngredient) => void}
        onList={onList}
      />
      <Problem id="recipe-ingredients-error" message={error} className="sr-only" />
    </m.div>
  );
}

/**
 * El lado blanco. Vive detrás de la tarjeta verde y sale de ahí: hacia la derecha o, en el celular, hacia abajo. Su contenido ya está
 * armado con el tamaño final, así que se lo va descubriendo; el borde que avanza lo funde en lugar de cortarlo.
 */
function Side({ stage, grown, phone, width: fixed, children }: { stage: ComposerStage; grown: boolean; phone: boolean; width: number; children: ReactNode }) {
  const { pose } = stage;
  const from = 56;
  // Cada una sale de la pose y no de otra de estas: en un salto (girar el celular) una derivada de otra se quedaría con el valor viejo.
  const beyond = (a: number, b: number) => (phone ? 0 : a + b);
  const below = (a: number, b: number) => (phone ? a + b : 0);
  const left = useTransform([pose.px, pose.pw], ([x = 0, w = 0]: number[]) => beyond(x, w));
  const top = useTransform([pose.py, pose.ph], ([y = 0, h = 0]: number[]) => below(y, h));
  const width = useTransform([pose.w, pose.px, pose.pw], ([all = 0, x = 0, w = 0]: number[]) => Math.max(0, all - beyond(x, w)));
  const height = useTransform([pose.h, pose.py, pose.ph], ([all = 0, y = 0, h = 0]: number[]) => Math.max(0, all - below(y, h)));
  const innerAt = ([all = 0, y = 0, h = 0]: number[]) => Math.max(0, all - below(y, h));
  const inner = useTransform([pose.ih, pose.py, pose.ph], innerAt);
  const room = useTransform([pose.ih, pose.py, pose.ph], (at: number[]) => `calc(${innerAt(at)}px - 11rem)`);
  const slide = useTransform(pose.side, (v) => -from * (1 - v));
  const edge = useTransform(pose.side, (v) => (v > 0.995 ? "none" : `linear-gradient(to ${phone ? "top" : "left"}, transparent, #000 ${Math.round(72 * Math.min(1, (1 - v) * 6))}px)`));
  return (
    <m.div
      inert={!grown}
      style={{ left, top, width, height, maskImage: edge, WebkitMaskImage: edge }}
      className="absolute z-[1] overflow-clip"
    >
      <m.div
        style={{ ...(phone ? { y: slide } : { x: slide }), opacity: useTransform(pose.on, inside), height: inner, width: fixed, "--list-room": room } as never}
        className="flex flex-col"
      >
        {children}
      </m.div>
    </m.div>
  );
}

/** El nombre de una parte, con un punto si le falta algo. Guarda el ancho en negrita: al elegir otra, nada se corre. */
function PartLabel({ text, missing }: { text: string; missing: boolean }) {
  return (
    <span className="relative inline-grid">
      {text}
      <span aria-hidden className="invisible h-0 overflow-hidden font-semibold">
        {text}
      </span>
      <span aria-hidden className={cn("recipe-missing", !missing && "scale-0 opacity-0")} />
      {missing ? <span className="sr-only">, falta completar</span> : null}
    </span>
  );
}

/** Una parte del lado blanco. Todas están montadas: lo escrito no se pierde y guardar sabe a cuál llevar. */
function PartBox({ name, on, className, children }: { name: Part; on: Part; className: string; children: ReactNode }) {
  const way = PARTS.findIndex((x) => x.value === name) - PARTS.findIndex((x) => x.value === on);
  return (
    <div
      data-part={name}
      data-on={way === 0 || undefined}
      inert={way !== 0}
      style={{ "--way": Math.sign(way) } as never}
      className={cn(
        "recipe-part absolute inset-x-0 bottom-0 overflow-y-auto overflow-x-clip overscroll-contain px-[var(--side-x)] [scrollbar-color:rgb(0_0_0/0.2)_transparent] [scrollbar-width:thin]",
        className,
      )}
    >
      <div className="pb-6 pt-3">{children}</div>
    </div>
  );
}
