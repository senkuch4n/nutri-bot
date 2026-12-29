"use client";

import { memo, useId, useLayoutEffect, useMemo, useRef, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { Check, Minus, Plus, Search, X } from "lucide-react";
import {
  MEASURE_TEXT, foodShelves, formatGrams, formatPlanKcal, measureItemGrams, measureSavedInMessage, resolvedMeasurePlural, searchFoods,
} from "@nutri-bot/core";
import { kcalText, nameParts } from "@/app/(panel)/alimentos/food-item";
import { SAVE_ERROR } from "@/app/(panel)/plantillas/save-tracker";
import { BrandSurface } from "@/components/brand-surface";
import { useFoodCatalog, type CatalogFood } from "@/components/food-catalog";
import { MeasureFormDialog } from "@/components/food-measures/measure-form-dialog";
import type { FoodMeasureView } from "@/components/food-measures/types";
import { NumericText } from "@/components/numeric-text";
import { RowGlide } from "@/components/row-glide";
import { SoftSwap } from "@/components/soft-swap";
import { Button, cn, filledInputClass } from "@/components/ui";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { arrive } from "@/lib/soft-focus";
import { useUnsent, type Unsent } from "@/lib/track-save";
import { Quantity } from "./edit-food";
import { useMenuOwner } from "./menu-owner";

const MAX_RESULTS = 30;
const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/** Lo que se va a sumar: un alimento de la tabla, o un texto que no suma kcal. */
export type Choice = { kind: "food"; food: CatalogFood } | { kind: "text"; label: string };

export interface AddSession {
  id: number;
  isOpen: boolean;
}

interface AddItemProps {
  mealId: string;
  /** "" = todos los días. */
  weekday: string;
  /** "Desayuno", "Almuerzo del martes". */
  where: string;
  /** Lo que suma hoy la comida; null si no se puede decir cuánto quedaría (opciones, sin kcal). */
  kcal: number | null;
  /** Los alimentos que ya tiene la comida. */
  inMeal: readonly string[];
  session: AddSession;
  hidden: boolean;
  /** Lo trae a la vista: hay algo sin agregar. */
  onShow: () => void;
}

/**
 * Sumar un alimento en dos momentos: se busca, y al elegirlo la lista se desenfoca y queda él solo, con sus kcal cambiando a medida que se
 * ajusta cuánto. Agregado, vuelve a la búsqueda para seguir con otro.
 */
export function AddItem({ mealId, weekday, where, kcal, inMeal, session, hidden, onShow }: AddItemProps) {
  const owner = useMenuOwner();
  const { measuresFor, addMeasure } = useFoodCatalog();
  const formRef = useRef<HTMLFormElement>(null);
  const [query, setQuery] = useState("");
  const [shelf, setShelf] = useState<string | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [grams, setGrams] = useState("100");
  /** null = en gramos. */
  const [measureId, setMeasureId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  /** Lo último que se sumó: la comida queda atrás del modal. */
  const [added, setAdded] = useState("");
  const [pending, startTransition] = useTransition();
  const [measuring, setMeasuring] = useState<{ open: boolean; from: HTMLElement | null }>({ open: false, from: null });

  const food = choice?.kind === "food" ? choice.food : null;
  const measures = food ? measuresFor(food.id) : [];
  const measure = measures.find(({ id }) => id === measureId) ?? null;
  const total = measure ? measureItemGrams(qty, measure.grams) : Number(grams) || 0;
  const adds = food?.kcalPer100 === undefined ? null : (food.kcalPer100 * total) / 100;
  const what = choice === null ? "" : choice.kind === "food" ? choice.food.name : choice.label;
  const wrong = food && !measure ? gramsError(grams, false) : null;

  const focus = (selector: string) => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }));

  function choose(next: Choice) {
    const first = next.kind === "food" ? measuresFor(next.food.id)[0] : undefined;
    setChoice(next);
    setMeasureId(first?.id ?? null);
    setQty(1);
    setGrams("100");
    setNote("");
    setProblem(null);
    setAdded("");
    // «arroz, Enter, 150, Enter»; con medida ya hay una cantidad razonable.
    focus(next.kind === "food" && !first ? "[data-grams]" : "[data-submit]");
  }
  function back(clean: boolean) {
    setChoice(null);
    setProblem(null);
    if (clean) setQuery("");
    focus("[role=combobox]");
  }

  const unsent = (form: HTMLFormElement): Unsent => {
    const data = new FormData(form);
    for (const [name, value] of Object.entries({ [owner.field]: owner.id, mealId, weekday })) data.set(name, value);
    return {
      lost: `No se agregó «${what}» a ${where}.`,
      action: "Agregar",
      send: async () => (wrong ? { ok: false, error: wrong } : ((await owner.addItem(data)) ?? { ok: true })),
    };
  };
  const send = useUnsent(
    `${owner.id}/${mealId}/agregar-${weekday}`,
    () => (session.isOpen && formRef.current && what ? unsent(formRef.current) : null),
    () => {
      onShow();
      setProblem("Todavía no lo agregaste. Tocá Agregar, o Cerrar para dejarlo.");
      focus("[data-submit]");
    },
  );

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !choice) return;
    setProblem(wrong);
    if (wrong) return focus("[data-grams]");
    const form = event.currentTarget;
    startTransition(async () => {
      const result = await send(unsent(form));
      if (!result.ok) return setProblem(result.error ?? SAVE_ERROR);
      setAdded(what);
      back(true);
    });
  }

  return (
    <>
      <form ref={formRef} onSubmit={onSubmit} hidden={hidden} noValidate data-add-panel className="min-h-0 flex-1 flex-col [&:not([hidden])]:flex">
        {/* La nube baja desde el borde del modal y se disuelve en la lista. Elegido el alimento, la suya es la de su tarjeta. */}
        <BrandSurface
          as="span"
          className={cn(
            "pointer-events-none !absolute inset-x-0 top-0 block h-[var(--cloud,14rem)] transition-opacity duration-300 [mask-image:linear-gradient(black_45%,transparent)] more-contrast:hidden forced-colors:hidden",
            choice && "opacity-0",
          )}
        />
        {/* Lo que se manda va acá: la copia que se desenfoca (SoftSwap) no lleva campos con nombre. */}
        {food ? <input type="hidden" name="foodId" value={food.id} /> : null}
        {choice?.kind === "text" ? <input type="hidden" name="customLabel" value={choice.label} /> : null}
        {measure ? (
          <>
            <input type="hidden" name="measureId" value={measure.id} />
            <input type="hidden" name="measureQty" value={String(qty).replace(".", ",")} />
          </>
        ) : food ? <input type="hidden" name="quantityGrams" value={grams} /> : null}
        <input type="hidden" name="notes" value={note} />

        <SoftSwap index={choice ? 1 : 0} className="min-h-0 flex-1 [&>div:last-child]:h-full">
          {choice ? (
            <div className="-mx-1 flex h-full flex-col gap-4 overflow-y-auto overscroll-contain px-1 pb-2">
              <Chosen choice={choice} kcal={adds} grams={total} onChange={() => back(false)}>
                {food && measure ? (
                  <Quantity
                    item={{ measure: { qty, name: measure.name, plural: resolvedMeasurePlural(measure), gramsPerUnit: measure.grams } }}
                    name={food.name}
                    onQuantity={setQty}
                    className="ml-0"
                  />
                ) : food ? (
                  <GramsStepper value={grams} name={food.name} invalid={Boolean(problem && wrong)} onChange={(next) => {
                    setGrams(next);
                    setProblem(null);
                  }} />
                ) : null}
              </Chosen>
              {food ? (
                <Units
                  measures={measures}
                  chosen={measure?.id ?? null}
                  onChoose={(id) => {
                    setMeasureId(id);
                    setProblem(null);
                  }}
                  onAdd={(from) => setMeasuring({ open: true, from })}
                />
              ) : null}
              <input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                aria-label="Nota"
                autoComplete="off"
                placeholder="Agregá una nota, si hace falta"
                className={cn(filledInputClass, "w-full shrink-0 transition-colors duration-200 placeholder:text-muted-foreground focus-visible:bg-background focus-visible:outline focus-visible:outline-[1.5px] focus-visible:-outline-offset-1 focus-visible:outline-[var(--brand)]")}
              />
            </div>
          ) : (
            <Finder
              query={query}
              onQuery={(next) => {
                setQuery(next);
                setAdded("");
              }}
              shelf={shelf}
              onShelf={setShelf}
              inMeal={inMeal}
              onChoose={choose}
            />
          )}
        </SoftSwap>

        <div className="flex min-h-14 shrink-0 items-center gap-3 pt-3">
          <div className="min-w-0 flex-1 text-callout">
            {problem ? <p role="alert" className="text-destructive">{problem}</p> : null}
            <p role="status" className={cn("text-muted-foreground", problem && "sr-only")}>
              {added ? (
                <span className="flex animate-fade-in items-center gap-2 text-foreground">
                  <Check aria-hidden strokeWidth={2.25} className="size-[1.125rem] shrink-0 text-success" />
                  <span className="min-w-0 truncate">{`Se agregó ${added}`}</span>
                </span>
              ) : null}
            </p>
            {!choice && !added ? <p className="px-1 text-subheadline text-muted-foreground">Las kcal son cada 100 g</p> : null}
            {!problem && !added && choice && kcal !== null && adds ? (
              <p className="tabular-nums text-muted-foreground">
                {`${where} queda en `}
                <NumericText value={kcal + adds} text={formatPlanKcal(kcal + adds)} className="font-medium text-foreground"><span className="whitespace-pre"> kcal</span></NumericText>
              </p>
            ) : null}
          </div>
          {choice ? (
            <Button data-submit type="submit" loading={pending} className="h-11 animate-fade-in rounded-full px-6">
              {pending ? "Agregando…" : "Agregar"}
            </Button>
          ) : null}
        </div>
      </form>
      {/* Fuera del <form>: el cuadro tiene el suyo. */}
      {food ? (
        <MeasureFormDialog
          open={measuring.open}
          origin={measuring.from}
          onClose={() => setMeasuring((now) => ({ ...now, open: false }))}
          food={{ id: food.id, name: food.name, kcalPer100: food.kcalPer100 ?? 0 }}
          onSaved={(saved) => {
            addMeasure(saved.foodId, saved);
            setMeasureId(saved.id);
            setQty(1);
          }}
          savedMessage={measureSavedInMessage(food.name)}
        />
      ) : null}
    </>
  );
}

const SHORT: Record<string, string> = { "Dulces y comidas al paso": "Dulces" };
/** El estante de los que ya se usaron en otras comidas. */
const MINE = "";
interface Section {
  title: string;
  options: Choice[];
}

/**
 * Buscar, como en Spotlight: lo escrito va grande sobre la nube del modal. Sin escribir se recorre la despensa por estantes, empezando por
 * lo que ya se usó en otra comida; escribiendo, la tabla y, al final, lo escrito como texto.
 */
function Finder({ query, onQuery, shelf, onShelf, inMeal, onChoose }: {
  query: string;
  onQuery: (query: string) => void;
  /** null = el primero que haya. */
  shelf: string | null;
  onShelf: (shelf: string) => void;
  /** Los que ya están en la comida: no se vuelven a ofrecer. */
  inMeal: readonly string[];
  onChoose: (choice: Choice) => void;
}) {
  const { foods, used } = useFoodCatalog();
  const { kind } = useMenuOwner();
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  /** -1 = ninguna: sin nada escrito, Enter no elige por su cuenta. */
  const [active, setActive] = useState(-1);
  const typed = query.trim();

  const pantry = useMemo(() => foodShelves(foods), [foods]);
  const mine = useMemo(() => used.filter((food) => !inMeal.includes(food.id)), [used, inMeal]);
  const picks = [...(mine.length > 0 ? [MINE] : []), ...pantry.map(({ title }) => title)];
  const current = shelf !== null && picks.includes(shelf) ? shelf : (picks[0] ?? MINE);
  const at = picks.indexOf(current);

  const sections = useMemo((): Section[] => {
    const asFood = (food: CatalogFood): Choice => ({ kind: "food", food });
    if (typed) return [{ title: "", options: [...searchFoods(foods, typed, MAX_RESULTS).map(asFood), { kind: "text", label: typed }] }];
    if (current === MINE) return mine.length > 0 ? [{ title: "", options: mine.map(asFood) }] : [];
    const groups = pantry.find(({ title }) => title === current)?.groups ?? [];
    return groups.map(({ group, foods: list }) => ({ title: foodGroupShortLabel(group), options: list.map(asFood) }));
  }, [foods, mine, pantry, typed, current]);
  const options = useMemo(() => sections.flatMap((section) => section.options), [sections]);
  const missing = typed !== "" && options.length === 1;
  const selected = options[active];
  const optionId = (i: number) => `${id}-${i}`;

  // Otra lista: desde arriba. De un estante a otro, además, toma el foco desde el lado al que se va.
  const before = useRef({ at, typed });
  useLayoutEffect(() => {
    const was = before.current;
    before.current = { at, typed };
    const el = scroller.current;
    if (!el || (was.at === at && was.typed === typed)) return;
    el.scrollTop = 0;
    if ((was.typed === "") !== (typed === "")) arrive(el, { x: 0, y: 6, blur: 8 });
    else if (!typed) arrive(el, { x: at > was.at ? 12 : -12, y: 0, blur: 10 });
  }, [at, typed]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (options.length === 0) return;
      const next = event.key === "ArrowDown" ? (active + 1) % options.length : active <= 0 ? options.length - 1 : active - 1;
      setActive(next);
      const row = document.getElementById(optionId(next));
      // Con la primera se ve también el nombre de su grupo.
      if (next === 0) scroller.current?.scrollTo({ top: 0 });
      else row?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (selected) onChoose(selected);
    } else if (event.key === "Escape" && query) {
      event.preventDefault();
      type("");
    }
  }
  function type(next: string) {
    setActive(next.trim() ? 0 : -1);
    onQuery(next);
  }
  /** La fila bajo el puntero: un solo oyente para toda la lista. */
  const rowAt = (target: EventTarget) => {
    const row = target instanceof Element ? target.closest<HTMLElement>("[data-row]") : null;
    return row ? Number(row.dataset.row) : -1;
  };

  let i = 0;
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center gap-3 px-1">
        <Search aria-hidden strokeWidth={2} className="size-6 shrink-0" />
        <input
          type="text"
          role="combobox"
          aria-label="Alimento"
          aria-expanded={typed !== ""}
          aria-controls={id}
          aria-autocomplete="list"
          aria-activedescendant={selected ? optionId(active) : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder="Buscá un alimento"
          value={query}
          onChange={(event) => type(event.target.value)}
          onKeyDown={onKeyDown}
          className="h-14 min-w-0 flex-1 bg-transparent text-[1.75rem] font-semibold tracking-[-0.025em] outline-none placeholder:text-foreground/60 max-md:text-2xl"
        />
        {query ? (
          <button
            type="button"
            aria-label="Borrar lo escrito"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => type("")}
            className="press-sm grid size-8 shrink-0 animate-fade-in place-items-center rounded-full bg-white/60 hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring max-md:size-11"
          >
            <X aria-hidden strokeWidth={2.25} className="size-4" />
          </button>
        ) : null}
      </div>
      {/* Mismo alto con estantes o con el resultado: la lista no salta al escribir. */}
      <div className="mt-1 flex h-11 shrink-0 items-center px-1 text-callout">
        {typed ? (
          <p className="text-foreground/75">{missing ? "No está en la tabla. Podés sumarlo como texto." : foundText(options.length - 1)}</p>
        ) : (
          <div role="group" aria-label="Estante" className="-mx-1 flex h-full gap-5 overflow-x-auto px-1 [scrollbar-width:none]">
            {picks.map((title) => (
              <button
                key={title}
                type="button"
                aria-pressed={title === current}
                aria-label={SHORT[title] ? title : undefined}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  setActive(-1);
                  onShelf(title);
                }}
                className={cn(
                  "h-full shrink-0 whitespace-nowrap rounded-md font-medium transition-colors duration-200 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                  title === current ? "text-foreground" : "text-foreground/60",
                )}
              >
                {title === MINE ? (kind === "plan" ? "Del plan" : "Del menú") : (SHORT[title] ?? title)}
              </button>
            ))}
          </div>
        )}
      </div>
      <div
        ref={scroller}
        className="-mx-5 mt-1 min-h-0 max-md:-mx-4 flex-1 overflow-y-auto overscroll-contain pb-6 [mask-image:linear-gradient(transparent,black_0.75rem,black_calc(100%-2.5rem),transparent)]"
      >
        <div
          id={id}
          role="listbox"
          aria-label="Alimentos"
          className="relative isolate pt-3"
          // El foco se queda en el buscador.
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            const chosen = options[rowAt(event.target)];
            if (chosen) onChoose(chosen);
          }}
          onMouseMove={(event) => {
            const over = rowAt(event.target);
            if (over >= 0 && over !== active) setActive(over);
          }}
          onMouseLeave={() => {
            if (!typed) setActive(-1);
          }}
        >
          <RowGlide row={selected ? optionId(active) : null} order={sections} />
          {sections.map((section) => (
            <div key={section.title} role={section.title ? "group" : "presentation"} aria-label={section.title || undefined} className="pb-3 last:pb-0">
              {section.title ? <p aria-hidden className="px-6 pb-1 pt-2 max-md:px-5 text-subheadline text-muted-foreground">{section.title}</p> : null}
              {section.options.map((option) => {
                const n = i++;
                return <Row key={option.kind === "food" ? option.food.id : "texto"} option={option} id={optionId(n)} n={n} selected={n === active} />;
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const foundText = (count: number) => (count >= MAX_RESULTS ? `Los ${MAX_RESULTS} más parecidos` : count === 1 ? "1 alimento" : `${count} alimentos`);

/** Una fila en un renglón: qué es, en negrita; cómo viene, en gris; y sus kcal. Con memo: un estante puede tener cientos. */
const Row = memo(function Row({ option, id, n, selected }: { option: Choice; id: string; n: number; selected: boolean }) {
  const { head, rest } = option.kind === "food" ? nameParts(option.food.name) : { head: `Agregar «${option.label}»`, rest: "" };
  const kcal = option.kind === "food" ? option.food.kcalPer100 : undefined;
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      data-row={n}
      className={cn(
        "mx-3 flex min-h-11 cursor-pointer items-center gap-4 rounded-2xl px-3 py-2 text-body active:opacity-70 max-md:mx-0 max-md:min-h-12 max-md:rounded-none max-md:px-5",
        selected && "max-md:bg-[oklch(0.95_calc(0.025*var(--brand-glow))_var(--brand-hue))]",
      )}
    >
      <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere]">
        <span className="font-semibold">{head}</span>
        <span className={cn("transition-colors duration-200", selected ? "text-foreground/75" : "text-muted-foreground")}>{rest}</span>
      </span>
      {option.kind === "text" ? <span className="shrink-0 text-callout text-muted-foreground">Como texto, sin kcal</span> : null}
      {kcal === undefined ? null : (
        <span className="shrink-0 tabular-nums">
          <span className="font-medium">{kcalText(kcal)}</span>
          <span className={cn("text-callout transition-colors duration-200", selected ? "text-foreground/75" : "text-muted-foreground")}> kcal</span>
        </span>
      )}
    </div>
  );
});

/** Lo elegido, en la nube: qué es, cuánto suma y con qué se ajusta. */
function Chosen({ choice, kcal, grams, onChange, children }: {
  choice: Choice;
  kcal: number | null;
  grams: number;
  onChange: () => void;
  children: React.ReactNode;
}) {
  const food = choice.kind === "food" ? choice.food : null;
  const macros = food?.macrosPer100;
  return (
    <BrandSurface className="shrink-0 rounded-[1.75rem] p-5 more-contrast:border more-contrast:border-input sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-pretty text-title-3 font-semibold [overflow-wrap:anywhere]">{food ? food.name : choice.kind === "text" ? choice.label : ""}</p>
          <p className="mt-0.5 text-callout text-foreground/75">{food ? foodGroupShortLabel(food.group) : "Como texto: no suma kcal al día"}</p>
        </div>
        <Button type="button" variant="ghost" onClick={onChange} className="h-9 shrink-0 rounded-full bg-white/60 px-4 hover:bg-white/90 max-md:h-11">
          Cambiar
        </Button>
      </div>
      {food ? (
        <div className="mt-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
          <div>
            {kcal === null || grams === 0 ? (
              <p className="text-title-3 text-foreground/75">Sin cantidad</p>
            ) : (
              <p className="text-title-3 font-normal">
                <NumericText value={kcal} text={integer.format(kcal)} className="text-[4rem] font-semibold leading-none tracking-[-0.045em]"><span className="whitespace-pre"> kcal</span></NumericText>
              </p>
            )}
            {macros ? (
              <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-0.5 text-callout tabular-nums text-foreground/75">
                {([["Proteínas", macros.protein], ["Carbohidratos", macros.carbs], ["Grasas", macros.fat]] as const).map(([label, per100]) => (
                  <div key={label} className="flex gap-1 whitespace-nowrap">
                    <dt>{label}</dt>
                    <dd className="font-medium text-foreground">{formatGrams((per100 * grams) / 100)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>
          {children}
        </div>
      ) : null}
    </BrandSurface>
  );
}

const STEP = 10;
/** Los gramos, de a 10 o escritos. En blanco es "sin cantidad". */
function GramsStepper({ value, name, invalid, onChange }: { value: string; name: string; invalid: boolean; onChange: (value: string) => void }) {
  const grams = Number(value) || 0;
  const button = "press-sm grid size-10 shrink-0 place-items-center rounded-full hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:opacity-40 max-md:size-11 [&_svg]:size-4";
  return (
    <div role="group" aria-label={`Cantidad de ${name}`} className={cn("flex items-center rounded-full bg-background p-0.5 shadow-card", invalid && "outline outline-2 outline-destructive")}>
      <button type="button" aria-label={`Menos ${STEP} gramos`} disabled={grams <= 1} onClick={() => onChange(String(Math.max(1, grams - STEP)))} className={button}><Minus aria-hidden /></button>
      <label className="flex min-h-10 cursor-text items-center gap-1 rounded-full px-2 text-body font-semibold tabular-nums focus-within:outline focus-within:outline-2 focus-within:outline-ring">
        <input
          data-grams
          aria-label="Gramos"
          aria-invalid={invalid || undefined}
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          value={value}
          onChange={(event) => onChange(event.target.value.trim())}
          onFocus={(event) => event.target.select()}
          style={{ width: `${Math.max(3, value.length) + 0.25}ch` }}
          className="bg-transparent text-right outline-none max-md:text-base"
        />
        <span aria-hidden className="font-normal">g</span>
      </label>
      <button type="button" aria-label={`Más ${STEP} gramos`} disabled={grams + STEP > 99999} onClick={() => onChange(String(grams + STEP))} className={button}><Plus aria-hidden /></button>
    </div>
  );
}

/** Con qué se mide: gramos, o una de las medidas caseras del alimento. */
function Units({ measures, chosen, onChoose, onAdd }: {
  measures: readonly FoodMeasureView[];
  chosen: string | null;
  onChoose: (id: string | null) => void;
  onAdd: (from: HTMLElement) => void;
}) {
  const pill = "press-sm inline-flex min-h-10 items-center gap-1.5 rounded-full px-4 text-callout transition-colors duration-200 max-md:min-h-11";
  return (
    <div className="flex shrink-0 flex-wrap gap-2">
      {measures.length > 0 ? (
        <div role="group" aria-label={MEASURE_TEXT.modeAria} className="contents">
          {[...measures.map(({ id, name, grams }) => ({ id, label: name, about: formatGrams(grams) })), { id: null, label: "Gramos", about: null }].map(({ id, label, about }) => (
            <button
              key={id ?? "g"}
              type="button"
              aria-pressed={chosen === id}
              onClick={() => onChoose(id)}
              className={cn(pill, chosen === id ? "bg-foreground font-medium text-background" : "bg-secondary hover:bg-fill-hover")}
            >
              <span className="first-letter:uppercase">{label}</span>
              {about ? <span className={chosen === id ? "opacity-75" : "text-muted-foreground"}>{about}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <button type="button" onClick={(event) => onAdd(event.currentTarget)} className={cn(pill, "text-muted-foreground hover:bg-overlay-hover hover:text-foreground", measures.length === 0 && "-ml-3")}>
        <Plus aria-hidden className="size-4" />
        {measures.length > 0 ? "Otra medida" : "Agregar una medida casera"}
      </button>
    </div>
  );
}

/**
 * Por qué no valen los gramos escritos; null si se pueden mandar: un entero desde 0, y vacío es "sin cantidad". `unreadable`: hay algo
 * escrito que no es un número.
 */
export function gramsError(value: string, unreadable: boolean): string | null {
  if (unreadable) return "Escribí la cantidad con números.";
  if (value === "") return null;
  const grams = Number(value);
  if (!Number.isFinite(grams)) return "Escribí la cantidad con números.";
  if (grams < 0) return "La cantidad no puede ser negativa.";
  return Number.isInteger(grams) ? null : "Poné gramos enteros, sin decimales.";
}
