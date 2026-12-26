"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type KeyboardEvent, type Ref } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { LayoutGroup, m } from "motion/react";
import { foodSearchText, matchesFoodQuery, sortFoodsBy, type FoodSortKey } from "@nutri-bot/core";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { Label } from "@/components/primitives/label";
import { Switch } from "@/components/primitives/switch";
import { SearchPill } from "@/components/search-pill";
import { SegmentedControl, type SegmentedOption } from "@/components/segmented-control";
import { useOverflowEdges } from "@/components/shell/use-overflow-edges";
import { Button, ButtonLink, cn, filledSurfaceClass } from "@/components/ui";
import { FOOD_GROUPS, foodGroupLabel, foodGroupShortLabel } from "@/lib/food-groups";
import { springs } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { setFoodActiveAction } from "./actions";
import { FoodFacts, type FoodFactsData } from "./food-facts";
import { ScrollLetter } from "./scroll-letter";

export interface FoodRow extends FoodFactsData {
  name: string;
  group: string;
  source: "SARA2" | "PROPIO";
  active: boolean;
}

/** Filas que se dibujan de entrada. */
const CHUNK = 60;
/** Filas que se suman, y a cuántos px del final (unas 25 filas): pocas y con tiempo, para no trabar el scroll. */
const STEP = 30;
const AHEAD = 1200;
/** Lo que tarda la entrada escalonada (home-enter); después, buscar no la repite. */
const INTRO_MS = 1000;
const DETAIL_ID = "alimento-elegido";

const SORTS: ReadonlyArray<SegmentedOption<FoodSortKey>> = [
  { value: "name", label: "Nombre" },
  { value: "kcalPer100", label: "kcal" },
  { value: "proteinPer100", label: "Prot.", "aria-label": "Proteínas" },
  { value: "carbsPer100", label: "Carbos", "aria-label": "Carbohidratos" },
  { value: "fatPer100", label: "Grasas" },
];

const countFormat = new Intl.NumberFormat("es-AR");
const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const foodsCount = (n: number) => `${countFormat.format(n)} ${n === 1 ? "alimento" : "alimentos"}`;

/**
 * Lista de alimentos y, al lado, el elegido (debajo en el celular), como en Servicios. Ordenar por un nutriente pone ese
 * valor en cada fila, con una barra contra el más alto, y las filas viajan a su lugar nuevo.
 */
export function FoodsList({ foods }: { foods: FoodRow[] }) {
  // Al volver de la ficha sigue elegido el mismo.
  const cameFrom = useSearchParams()?.get("alimento");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("");
  const [sort, setSort] = useState<FoodSortKey>("name");
  const [showInactive, setShowInactive] = useState(false);
  // Valor optimista por alimento hasta que llega la página revalidada.
  const [overrides, setOverrides] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [selectedId, setSelectedId] = useState(() => (foods.find((f) => f.id === cameFrom) ?? foods[0])?.id);
  const [limit, setLimit] = useState(() => CHUNK + Math.max(0, foods.findIndex((f) => f.id === selectedId)));
  // Sumar filas puede esperar: el scroll y los toques van primero.
  const [growing, startGrowing] = useTransition();
  // De qué lado entra el nombre del elegido; null hasta el primer cambio.
  const [from, setFrom] = useState<string | null>(null);

  const listRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  useOverflowEdges(listRef);

  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = window.setTimeout(() => setIntro(false), INTRO_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (cameFrom) listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "center" });
    // Solo al llegar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setOverrides((prev) => {
      if (prev.size === 0) return prev;
      const next = new Map(prev);
      for (const f of foods) if (next.get(f.id) === f.active) next.delete(f.id);
      return next.size === prev.size ? prev : next;
    });
  }, [foods]);

  // El texto de búsqueda se calcula una sola vez por alimento.
  const searchable = useMemo(() => foods.map((f) => ({ food: f, text: foodSearchText(f.name) })), [foods]);
  const isActive = (f: FoodRow) => overrides.get(f.id) ?? f.active;
  const inactiveCount = foods.filter((f) => !isActive(f)).length;

  const shown = useMemo(() => {
    const matching = searchable
      .filter(({ food, text }) => {
        if (!showInactive && !(overrides.get(food.id) ?? food.active)) return false;
        if (group && food.group !== group) return false;
        return matchesFoodQuery(text, query);
      })
      .map(({ food }) => food);
    return sortFoodsBy(matching, sort);
  }, [searchable, query, group, sort, showInactive, overrides]);

  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const f of foods) counts.set(f.group, (counts.get(f.group) ?? 0) + 1);
    return counts;
  }, [foods]);

  const selected = foods.find((f) => f.id === selectedId) ?? foods[0];
  if (!selected) return null;

  /** Otra búsqueda, grupo u orden: la lista empieza de arriba. */
  function restart() {
    setLimit(CHUNK);
    if (listRef.current) listRef.current.scrollTop = 0;
  }

  function select(food: FoodRow) {
    setFrom(shown.indexOf(food) > shown.findIndex((f) => f.id === selectedId) ? "1.5rem" : "-1.5rem");
    setSelectedId(food.id);
  }

  // Identidad estable para que las filas memorizadas no se vuelvan a dibujar; adentro, siempre lo último.
  const latestSelect = useRef(select);
  useLayoutEffect(() => {
    latestSelect.current = select;
  });
  const onSelectRow = useCallback((food: FoodRow) => {
    latestSelect.current(food);
    // En el celular el detalle está debajo de la lista: que se vea.
    detailRef.current?.scrollIntoView({ block: "nearest" });
  }, []);

  function onArrows(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button[data-food]")];
    const next = rows.indexOf(document.activeElement as HTMLButtonElement) + step;
    const food = shown[next];
    if (!food || !rows[next]) return;
    rows[next].focus();
    select(food);
  }

  async function setActive(food: FoodRow, active: boolean): Promise<void> {
    const put = (value: boolean | null) =>
      setOverrides((prev) => {
        const next = new Map(prev);
        if (value === null) next.delete(food.id);
        else next.set(food.id, value);
        return next;
      });
    put(active);
    try {
      await setFoodActiveAction(food.id, active);
    } catch {
      put(null);
      notify.error();
      return;
    }
    const toastId = `food-inactive:${food.id}`;
    if (active) {
      notify.dismiss(toastId);
      notify.saved("Vuelve a aparecer en tus planes");
    } else {
      notify.undo("Ya no aparece en tus planes", () => setActive(food, true), { id: toastId });
    }
  }

  const metric = sort === "name" ? "kcalPer100" : sort;
  const unit = metric === "kcalPer100" ? "kcal" : "g";
  const top = sort === "name" ? 0 : (shown[0]?.[metric] ?? 0);
  // Las filas solo se miden cuando cambia el orden o el filtro, no con cada elección.
  const arrangement = [sort, group, query, showInactive, overrides.size].join("|");

  return (
    <>
      <div className="grid items-start gap-6 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:min-h-0 lg:flex-1 lg:grid-rows-[minmax(0,1fr)] lg:items-stretch lg:gap-8">
        <div className="flex min-w-0 flex-col lg:min-h-0">
          <div className="mb-3 flex gap-2">
            <SearchPill
              value={query}
              onChange={(value) => {
                setQuery(value);
                restart();
              }}
              label="Buscar alimento"
              clearLabel="Borrar la búsqueda"
              className="min-w-0 flex-1"
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Grupo: ${group ? foodGroupLabel(group) : "todos"}`}
                  className={cn(
                    filledSurfaceClass,
                    "flex h-11 max-w-[45%] shrink-0 items-center gap-2 rounded-full px-5 text-callout transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    group && "bg-[var(--brand-soft)] font-medium text-[var(--brand)]",
                  )}
                >
                  <span className="truncate">
                    {group ? (
                      foodGroupShortLabel(group)
                    ) : "Grupos"}
                  </span>
                  <ChevronDown className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" sideOffset={8} className="max-h-[min(26rem,60dvh)] w-80 max-w-[calc(100vw-2rem)] rounded-3xl p-2">
                <DropdownMenuRadioGroup
                  value={group}
                  onValueChange={(value) => {
                    setGroup(value);
                    restart();
                  }}
                >
                  <GroupItem value="" label="Todos los grupos" count={foods.length} />
                  {FOOD_GROUPS.filter((g) => groupCounts.has(g)).map((g) => (
                    <GroupItem key={g} value={g} label={foodGroupShortLabel(g)} count={groupCounts.get(g) ?? 0} />
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <SegmentedControl
            aria-label="Ordenar por"
            value={sort}
            onValueChange={(value) => {
              setSort(value);
              restart();
            }}
            options={SORTS}
            fullWidth
            className="[&>button]:px-1"
          />
          <div className="flex min-h-11 items-center gap-4 px-5 text-footnote tabular-nums text-muted-foreground">
            <p role="status">{foodsCount(shown.length)}</p>
            {inactiveCount > 0 ? (
              <button
                type="button"
                aria-pressed={showInactive}
                onClick={() => setShowInactive(!showInactive)}
                className="min-h-11 rounded-md font-medium text-[var(--brand)] pressed:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
              >
                {showInactive ? "Ocultar inactivos" : `Ver inactivos (${countFormat.format(inactiveCount)})`}
              </button>
            ) : null}
            <p className="ml-auto shrink-0">cada 100 g</p>
          </div>
          <LayoutGroup>
            <div className="relative flex flex-col lg:min-h-0 lg:flex-1">
              {/* El margen negativo deja lugar al anillo de foco dentro del área con scroll. */}
              <m.div
                ref={listRef}
                layoutScroll
                onScroll={(e) => {
                  const el = e.currentTarget;
                  if (!growing && limit < shown.length && el.scrollHeight - el.clientHeight - el.scrollTop < AHEAD) {
                    startGrowing(() => setLimit(limit + STEP));
                  }
                }}
                onKeyDown={onArrows}
                className={cn(
                  "relative -mx-1 h-[21rem] overflow-y-auto overscroll-contain px-1 py-1 md:h-[34rem] lg:h-auto lg:min-h-0 lg:flex-1",
                  "[mask-image:linear-gradient(to_bottom,transparent,black_var(--fade-top),black_calc(100%-var(--fade-bottom)),transparent)]",
                  "[--fade-bottom:0px] [--fade-top:0px] data-[more-above]:[--fade-top:1.5rem] data-[more-below]:[--fade-bottom:2.5rem]",
                )}
              >
                <div className="relative isolate space-y-0.5">
                  {shown.slice(0, limit).map((f, i) => (
                    <FoodListRow
                      key={f.id}
                      food={f}
                      index={i}
                      chosen={f.id === selected.id}
                      active={isActive(f)}
                      value={`${upTo1.format(f[metric])} ${unit}`}
                      bar={top > 0 ? f[metric] / top : 0}
                      intro={intro}
                      arrangement={arrangement}
                      onSelect={onSelectRow}
                    />
                  ))}
                </div>
                {shown.length === 0 ? (
                  <div className="px-5 py-10 text-center">
                    <p className="text-callout text-muted-foreground">Ningún alimento coincide.</p>
                    <Button
                      variant="secondary"
                      className="mt-4 rounded-full"
                      onClick={() => {
                        setQuery("");
                        setGroup("");
                        restart();
                      }}
                    >
                      Limpiar filtros
                    </Button>
                  </div>
                ) : null}
              </m.div>
              {sort === "name" ? <ScrollLetter listRef={listRef} foods={shown} /> : null}
            </div>
          </LayoutGroup>
        </div>

        <FoodDetail
          ref={detailRef}
          food={selected}
          active={isActive(selected)}
          from={from}
          onToggle={(next) => void setActive(selected, next)}
        />
      </div>
    </>
  );
}

function GroupItem({ value, label, count }: { value: string; label: string; count: number }) {
  return (
    <DropdownMenuRadioItem
      value={value}
      // Lo elegido se marca con el tono de la marca, sin el punto de la primitiva.
      className="h-10 justify-between rounded-2xl px-4 pl-4 data-[state=checked]:bg-[var(--brand-soft)] data-[state=checked]:font-medium data-[state=checked]:text-[var(--brand)] [&>span:first-child]:hidden"
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className="tabular-nums opacity-60">{countFormat.format(count)}</span>
    </DropdownMenuRadioItem>
  );
}

/** Memorizada: sumar filas o elegir otra solo dibuja las que cambian. */
const FoodListRow = memo(function FoodListRow({
  food,
  index,
  chosen,
  active,
  value,
  bar,
  intro,
  arrangement,
  onSelect,
}: {
  food: FoodRow;
  index: number;
  chosen: boolean;
  active: boolean;
  value: string;
  /** Contra el más alto de la lista, de 0 a 1; 0 = sin barra. */
  bar: number;
  intro: boolean;
  arrangement: string;
  onSelect: (food: FoodRow) => void;
}) {
  return (
    <m.div
      layout="position"
      layoutDependency={arrangement}
      initial={intro ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={springs.standard}
    >
      <button
        type="button"
        data-food={food.id}
        aria-pressed={chosen}
        aria-controls={DETAIL_ID}
        onClick={() => onSelect(food)}
        className={cn(
          "group relative block w-full rounded-2xl text-left",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          chosen && "more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
          intro && index < 14 && "home-enter",
        )}
        style={{ "--i": Math.min(index, 8) } as CSSProperties}
      >
        <span
          aria-hidden
          className={cn("absolute inset-0 rounded-2xl transition-colors duration-hover", !chosen && "group-hover:bg-muted")}
        />
        {chosen ? (
          <m.span
            layoutId="food-selected"
            className="absolute inset-0 z-10 rounded-2xl bg-[oklch(0.94_0.032_var(--brand-hue))]"
            transition={springs.standard}
          />
        ) : null}
        <span className="pointer-events-none relative z-20 flex min-h-12 items-center justify-between gap-4 px-5 py-2">
          <span className={cn("min-w-0 truncate text-callout font-medium", !active && "text-muted-foreground")} title={food.name}>
            {food.name}
            {active ? null : <span className="font-normal"> · Inactivo</span>}
          </span>
          <span
            className={cn(
              "shrink-0 text-callout tabular-nums transition-colors duration-200",
              chosen ? "text-foreground/75" : "text-muted-foreground",
            )}
          >
            {value}
          </span>
          <span
            aria-hidden
            className="absolute inset-x-5 bottom-1 h-[3px] origin-left rounded-full bg-[var(--brand)] opacity-50 transition-transform duration-500 ease-out-soft motion-reduce:transition-none"
            style={{ transform: `scaleX(${bar})` }}
          />
        </span>
      </button>
    </m.div>
  );
});

function FoodDetail({
  ref,
  food,
  active,
  from,
  onToggle,
}: {
  ref: Ref<HTMLElement>;
  food: FoodRow;
  active: boolean;
  from: string | null;
  onToggle: (next: boolean) => void;
}) {
  return (
    <section
      ref={ref}
      id={DETAIL_ID}
      aria-label={food.name}
      className="home-enter flex flex-col rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] p-6 more-contrast:border-input sm:p-8 md:sticky md:top-6 lg:static lg:max-h-full lg:self-start lg:overflow-y-auto"
      style={{ "--i": 1 } as CSSProperties}
    >
      <div className="flex items-start justify-between gap-4">
        <div key={food.id} className={cn("min-w-0", from && "home-swap")} style={{ "--from": from } as CSSProperties}>
          <p className="text-footnote text-muted-foreground">{foodGroupLabel(food.group)}</p>
          {/* Dos líneas siempre: el resto no salta al pasar a un nombre largo. */}
          <h2 className="mt-0.5 line-clamp-2 min-h-[2lh] text-title-3 font-normal" title={food.name}>
            {food.name}
          </h2>
        </div>
        <div className="flex min-h-11 shrink-0 items-center gap-3">
          <Label htmlFor="en-tus-planes" className="hidden cursor-pointer text-callout text-muted-foreground xl:block">
            En tus planes
          </Label>
          <Switch
            id="en-tus-planes"
            tone="brand"
            checked={active}
            onCheckedChange={onToggle}
            aria-label={`Aparece al armar planes: ${food.name}`}
            title="Aparece al armar planes y plantillas"
          />
        </div>
      </div>

      <div className="mt-2">
        <FoodFacts food={food} />
      </div>

      <ButtonLink
        href={`/alimentos/${food.id}`}
        className="mt-6 shrink-0 self-start rounded-full bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[oklch(0.48_0.11_var(--brand-hue)/0.18)] pressed:bg-[oklch(0.48_0.11_var(--brand-hue)/0.22)]"
      >
        Ver ficha completa
      </ButtonLink>
    </section>
  );
}
