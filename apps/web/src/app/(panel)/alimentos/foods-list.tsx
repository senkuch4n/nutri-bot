"use client";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { energyProfile, findFoods, foodSearchText, foodSections, foodShelves } from "@nutri-bot/core";
import { SearchPill } from "@/components/search-pill";
import { cn } from "@/components/ui";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { isPlainLeftClick } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { useFocusRing } from "../recetas/focus-ring";
import { setFoodActiveAction } from "./actions";
import { choose, confirm, reject, save, type Choices } from "./food-choices";
import { whole, type FoodItem, type FoodRow } from "./food-row";
import { onArrows } from "./foods-arrows";
import { frameProps, useLastShelf } from "./foods-frame";
import { FoodsGroupMenu, type GroupOption } from "./foods-group-menu";
import { createFoodsHistory, foodsHref, readFoodsPlace, type FoodsPlace } from "./foods-history";
import { FoodsLight } from "./foods-light";
import { lightOf } from "./foods-lights";
import { NoFoods } from "./foods-none";
import { restingTop } from "./foods-scroll";
import { rememberShelf, shelfOfGroup, startShelf } from "./foods-shelf";
import { FoodsShelves } from "./foods-shelves";
import { FoodsSiblings } from "./foods-siblings";
import { FoodsTable, PEEK, type Panel } from "./foods-table";
import { useTyping } from "./foods-typing";
import { HOME, inGroup, isHome, placeText, type View } from "./foods-view";
import "./alimentos.css";

export type { FoodRow } from "./food-row";

/** Los estantes. */
const NOWHERE: FoodsPlace = { group: "", inactive: false, food: null };
const NO_IDS: ReadonlySet<string> = new Set();

/**
 * Alimentos, «La luz»: una sola superficie con los estantes. Al entrar a un grupo o al buscar, se pliega hasta ser el encabezado y abajo
 * quedan los alimentos. Se busca escribiendo en cualquier lado.
 */
export function FoodsList({
  foods,
  shelf: saved = null,
}: {
  foods: FoodRow[];
  /** El último estante que se usó, como lo leyó el servidor. */
  shelf?: string | null;
}) {
  const params = useSearchParams()?.toString() ?? "";
  const items = useMemo<FoodItem[]>(
    () =>
      foods.map((f) => ({
        ...f,
        searchText: foodSearchText(f.name),
        profile: energyProfile({ protein: f.proteinPer100, carbs: f.carbsPer100, fat: f.fatPer100, alcohol: f.alcoholPer100 }),
      })),
    [foods],
  );

  // Valor optimista por alimento hasta que llega la página revalidada.
  const [choices, setChoices] = useState<Choices>(new Map());
  const isActive = (f: FoodRow) => choices.get(f.id)?.on ?? f.active;

  /** Lo que pide la dirección, si existe: un alimento se ve en su grupo, entre los que se usan o entre los que no. */
  function read(place: FoodsPlace): { view: View; food: string | null } {
    const food = items.find((f) => f.id === place.food);
    if (food) return { view: { ...HOME, group: food.group, inactive: !isActive(food) }, food: food.id };
    const group = items.some((f) => f.group === place.group) ? place.group : "";
    return { view: { ...HOME, group, inactive: place.inactive }, food: null };
  }

  const [arrived] = useState(() => read(readFoodsPlace(params)));
  const remembered = useLastShelf(saved);
  const [view, setView] = useState(arrived.view);
  const [panels, setPanels] = useState<readonly Panel[]>(arrived.food ? [{ id: arrived.food, open: true, still: true }] : []);
  // Los que se prendieron o apagaron acá: su fila queda donde está hasta la próxima búsqueda, así nada salta bajo el puntero.
  const [stay, setStay] = useState(NO_IDS);
  /** Grupos que, al buscar, ya se pidieron enteros. */
  const [expanded, setExpanded] = useState(NO_IDS);

  // También cuando cambian las elecciones: la página nueva puede llegar antes que la respuesta.
  useEffect(() => setChoices((prev) => confirm(prev, foods)), [foods, choices]);

  // Armar una lista larga puede esperar: lo que se escribe va primero.
  const applied = useDeferredValue(view);
  const inside = !isHome(applied);

  const active = useMemo(() => items.filter((f) => choices.get(f.id)?.on ?? f.active), [items, choices]);
  const shelves = useMemo(() => foodShelves(active), [active]);
  const titles = shelves.map((s) => s.title);
  const [picked, setPicked] = useState(() => startShelf(titles, { group: view.group, remembered }));
  // Adentro de un grupo, el suyo aunque ya no quede ninguno en los planes; en los estantes, uno que se vea.
  const shelf = view.group ? picked : startShelf(titles, { group: "", remembered: picked });
  useEffect(() => {
    if (shelf) rememberShelf(shelf);
  }, [shelf]);
  const shown = useMemo(
    () => findFoods(items.filter((f) => stay.has(f.id) || (choices.get(f.id)?.on ?? f.active) !== applied.inactive), applied),
    [items, choices, stay, applied],
  );
  const offCount = items.length - active.length;
  const count = inside ? shown.filter((f) => isActive(f) !== applied.inactive).length : active.length;

  // Lo que llega entra desde su lado, sin esperar a nada; de un grupo a otro, solo se funde.
  const place = inside ? applied.group || "*" : "";
  const [came, setCame] = useState({ place, slides: false });
  if (came.place !== place) setCame({ place, slides: !came.place || !place });

  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLTableSectionElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  useTyping(search);
  /** Dónde estaban los estantes al dejarlos. */
  const homeTop = useRef(0);
  /** A dónde va el foco cuando se vea lo nuevo; null si se queda. */
  const focusOn = useRef<"title" | "group" | null>(null);
  /** El alimento con el que se llega (de la ficha, o con Adelante): hay que dejarlo a la vista. */
  const bring = useRef(arrived.food);
  const lastGroup = useRef(view.group);
  const ring = useFocusRing();
  const history = useRef<ReturnType<typeof createFoodsHistory> | null>(null);
  /** La fila que se tocó no se mueve mientras algo crece o se cierra arriba de ella, salvo que la persona scrollee. */
  const hold = useRef<{ id: string; row: HTMLElement; from: number; to: number | null; start: number; progress: number } | null>(null);

  /** Pasa a mirar otra cosa. */
  function show(next: View, food: string | null = null) {
    if (isHome(view) && !isHome(next)) homeTop.current = scroller.current?.scrollTop ?? 0;
    if (next.group) {
      lastGroup.current = next.group;
      setPicked(shelfOfGroup(next.group));
    }
    hold.current = null;
    bring.current = food;
    setView(next);
    setPanels(food ? [{ id: food, open: true, still: true }] : []);
    setStay(NO_IDS);
    setExpanded(NO_IDS);
  }
  function change(next: Partial<View>, focus: "title" | "group" | null = null) {
    const to = { ...view, ...next };
    ring.act();
    focusOn.current = focus;
    show(to);
    const href = foodsHref({ ...to, food: null });
    if (isHome(to)) {
      if (!isHome(view)) history.current?.leave();
    } else if (isHome(view)) history.current?.enter(href);
    else history.current?.replace(href);
  }
  const back = () => change(HOME, "group");
  const seeActive = () => change(HOME, "title");
  const clear = () => change({ query: "", group: "" }, "title");

  // ── Un alimento ───────────────────────────────────────────────────────────────────────────────────────────────────
  function openFood(food: FoodItem, row: HTMLElement) {
    const closes = panels.some((p) => p.id === food.id && p.open);
    hold.current = closes ? null : { id: food.id, row, from: row.getBoundingClientRect().top, to: null, start: 0, progress: 0 };
    const others = panels.filter((p) => p.id !== food.id).map((p) => ({ ...p, open: false }));
    setPanels([...others, { id: food.id, open: !closes, still: false }]);
    history.current?.replace(foodsHref({ ...view, food: closes ? null : food.id }));
  }

  /** Cuántas veces se prendió o apagó cada uno: la última es la que vale. */
  const turns = useRef(new Map<string, number>());
  async function setActive(food: FoodRow, on: boolean): Promise<void> {
    const turn = (turns.current.get(food.id) ?? 0) + 1;
    turns.current.set(food.id, turn);
    setStay((prev) => new Set(prev).add(food.id));
    setChoices((prev) => choose(prev, food.id, on, turn));
    let failed = false;
    try {
      await setFoodActiveAction(food.id, on);
    } catch {
      failed = true;
    }
    // Mientras se guardaba se eligió otra cosa: el aviso lo da esa.
    if (turns.current.get(food.id) !== turn) return;
    if (failed) {
      setChoices((prev) => reject(prev, food.id, turn));
      notify.error();
      return;
    }
    setChoices((prev) => save(prev, food.id, turn));
    const toastId = `food-inactive:${food.id}`;
    if (on) {
      notify.dismiss(toastId);
      notify.saved("Vuelve a aparecer en tus planes");
    } else {
      notify.undo("Ya no aparece en tus planes", () => setActive(food, true), { id: toastId });
    }
  }

  // Identidad estable para las filas memorizadas y para lo que escucha la ventana; adentro, siempre lo último.
  const latest = useRef({ show, read, back, seeActive, view, panels, openFood, setActive });
  useLayoutEffect(() => {
    latest.current = { show, read, back, seeActive, view, panels, openFood, setActive };
  });
  const onOpen = useCallback((food: FoodItem, row: HTMLElement) => latest.current.openFood(food, row), []);
  const onToggle = useCallback((food: FoodItem, next: boolean) => void latest.current.setActive(food, next), []);
  const onGone = useCallback((id: string) => setPanels((prev) => prev.filter((p) => p.id !== id || p.open)), []);
  const onGrow = useCallback((id: string, progress: number, height: number) => {
    const h = hold.current;
    const box = scroller.current;
    if (!h || !box) return;
    if (id === h.id) {
      if (h.to === null) {
        h.to = restingTop(box, head.current, h.row.offsetHeight + height, h.from);
        h.start = Math.min(progress, 0.99);
      }
      h.progress = progress;
    }
    if (h.to === null) return;
    const p = Math.max(0, (h.progress - h.start) / (1 - h.start));
    const off = h.row.getBoundingClientRect().top - (h.from + (h.to - h.from) * p);
    if (Math.abs(off) >= 0.5) box.scrollTop += off;
  }, []);
  useEffect(() => {
    const free = () => void (hold.current = null);
    const events = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
    for (const type of events) window.addEventListener(type, free, { passive: true, capture: true });
    return () => {
      for (const type of events) window.removeEventListener(type, free, { capture: true });
    };
  }, []);

  // ── La dirección, el scroll y el foco ─────────────────────────────────────────────────────────────────────────────
  useEffect(() => {
    const own = (history.current ??= createFoodsHistory(window, (place) => {
      const to = latest.current.read(place);
      focusOn.current = isHome(to.view) ? "group" : "title";
      latest.current.show(to.view, to.food);
    }));
    window.addEventListener("popstate", own.popped);
    return () => window.removeEventListener("popstate", own.popped);
  }, []);
  useEffect(() => history.current?.synced(), [params]);
  // Sin dependencias: Next puede borrar la marca en cualquier cambio suyo, y todos vuelven a dibujar esta pantalla.
  useEffect(() => history.current?.keep());
  useEffect(() => {
    // Una búsqueda tiene la misma dirección que los estantes: para Next, el enlace "Alimentos" de la sidebar no lleva a ningún lado.
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || !isPlainLeftClick(e) || (link.target && link.target !== "_self")) return;
      if (link.getAttribute("href") !== foodsHref(NOWHERE) || link.href !== window.location.href || isHome(latest.current.view)) return;
      e.preventDefault();
      latest.current.seeActive();
    };
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, []);

  /** Deja a la vista un alimento que ya está abierto. */
  function bringFood(id: string) {
    const button = root.current?.querySelector<HTMLElement>(`[data-food="${CSS.escape(id)}"]`);
    const row = button?.closest("tr");
    const detail = button && document.getElementById(button.getAttribute("aria-controls") ?? "");
    if (!row || !detail || !scroller.current) return;
    const to = restingTop(scroller.current, head.current, row.offsetHeight + detail.offsetHeight, Infinity);
    scroller.current.scrollTop += row.getBoundingClientRect().top - to;
  }

  const was = useRef(inside);
  useLayoutEffect(() => {
    if (!scroller.current) return;
    // Otro grupo, otra búsqueda u otro orden empiezan de arriba; los estantes, donde estaban.
    if (inside) scroller.current.scrollTop = 0;
    else if (was.current) scroller.current.scrollTop = homeTop.current;
    was.current = inside;
    if (bring.current) bringFood(bring.current);
    const to = focusOn.current;
    focusOn.current = null;
    if (to === "title") ring.move(title.current);
    if (to === "group") {
      const entry = root.current?.querySelector<HTMLElement>(`[data-group="${CSS.escape(lastGroup.current)}"]`);
      ring.move(entry ?? root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? title.current);
      entry?.scrollIntoView({ block: "nearest" });
    }
    // Solo cuando cambia lo que se mira.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applied]);

  // La superficie se pliega hasta el lugar del encabezado, que crece si su texto no entra (alimentos.css, --band-h).
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el || !inside) return;
    const measure = () => root.current?.style.setProperty("--band-h", `${el.offsetHeight}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [inside]);

  useEffect(() => {
    // Escape cierra el alimento y, si no hay ninguno, vuelve a los estantes. En el buscador y en un menú abierto, ese Escape es suyo.
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.target instanceof HTMLInputElement && e.target.type === "search") return;
      const now = latest.current;
      if (isHome(now.view)) return;
      const open = now.panels.find((p) => p.open);
      const row = open && root.current?.querySelector<HTMLElement>(`[data-food="${CSS.escape(open.id)}"]`);
      if (row) {
        row.focus({ preventScroll: true });
        row.click();
      } else now.back();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ── Lo que se ve ──────────────────────────────────────────────────────────────────────────────────────────────────
  const lastPortion = useRef("100");
  const { heading, status } = placeText(applied, count);
  // El título se funde cuando cambia, no al llegar.
  const [named, setNamed] = useState({ heading, fades: false });
  if (named.heading !== heading) setNamed({ heading, fades: true });

  /** Los grupos entre los que se puede pasar: los del estante que tienen algo, y el que está abierto. */
  const siblings = useMemo(() => {
    if (!inGroup(applied) || applied.inactive) return [];
    const mine = foodShelves(items).find((s) => s.title === shelfOfGroup(applied.group));
    const groups = (mine?.groups ?? []).filter((g) => g.group === applied.group || g.foods.some((f) => choices.get(f.id)?.on ?? f.active));
    return groups.length > 1 ? groups.map((g) => g.group) : [];
  }, [applied, items, choices]);
  const options = inside && !(inGroup(applied) && !applied.inactive) ? groupOptions(items.filter((f) => isActive(f) !== applied.inactive)) : null;
  const narrows = options !== null && (shown.length > 0 || applied.group !== "");

  const sections = !applied.group && applied.sort === "name" ? foodSections(shown, applied.query.trim() ? "match" : "table") : null;

  /** "Ver los 18": el foco sigue en el primero que apareció. */
  function expand(group: string, section: HTMLElement | null) {
    ring.act();
    setExpanded((prev) => new Set(prev).add(group));
    requestAnimationFrame(() => ring.move(section?.querySelectorAll<HTMLElement>("[data-food]")[PEEK]));
  }

  const light = lightOf(shelf);
  const row =
    siblings.length > 0 ? (
      <FoodsSiblings shelf={shelfOfGroup(applied.group)} groups={siblings} current={applied.group} onPick={(group) => change({ group })} />
    ) : narrows || applied.inactive ? (
      <div className="foods-links">
        {narrows ? (
          <FoodsGroupMenu
            value={applied.group}
            options={options}
            onChange={(group) => change({ group }, group || view.query.trim() || view.inactive ? null : "title")}
          />
        ) : null}
        {applied.inactive ? (
          <button type="button" onClick={seeActive} className="foods-link">
            Ver los que usás
          </button>
        ) : null}
      </div>
    ) : null;

  return (
    <div
      ref={root}
      {...frameProps(light, inside)}
      data-row={row ? (siblings.length > 0 ? "siblings" : "links") : undefined}
      onKeyDown={onArrows}
    >
      <FoodsLight light={light} open={inside} />
      <header ref={bar} className="foods-bar">
        {inside ? (
          <button type="button" onClick={back} aria-label="Volver a los estantes" className="foods-back press">
            <ChevronLeft className="size-5" strokeWidth={1.75} aria-hidden />
          </button>
        ) : null}
        <div className="foods-title">
          <h1 ref={title} tabIndex={-1}>
            <span key={heading} className={named.fades ? "animate-fade-in" : undefined}>
              {heading}
            </span>
          </h1>{" "}
          <p role="status">{status}</p>{" "}
          {!inside && offCount > 0 ? (
            <div className="foods-out">
              <button type="button" onClick={() => change({ inactive: true }, "title")} className="foods-link">
                {whole.format(offCount)} fuera de tus planes
              </button>
            </div>
          ) : null}
        </div>
        {row}
        <SearchPill
          inputRef={search}
          value={view.query}
          // Lo que se empieza a escribir se busca en todos los grupos; después se puede elegir uno.
          onChange={(next) => change({ query: next, ...(view.query ? {} : { group: "" }) })}
          label="Buscar en todos los alimentos"
          clearLabel="Borrar la búsqueda"
          className="foods-search"
        />
      </header>

      <div ref={scroller} className="foods-scroll">
        {inside ? (
          <section key={place} aria-label="Alimentos" className={cn("foods-list", came.slides ? "foods-arrive" : "animate-fade-in")}>
            {shown.length === 0 ? (
              <NoFoods
                view={applied}
                items={items}
                isActive={isActive}
                onClear={clear}
                onSeeActive={seeActive}
                onSeeInactive={() => change({ inactive: true, group: "" }, "title")}
              />
            ) : (
              <>
                <FoodsTable
                  foods={shown}
                  sections={sections}
                  sort={applied.sort}
                  matching={applied.query.trim() !== ""}
                  panels={panels}
                  isActive={isActive}
                  showGroup={!inGroup(applied)}
                  expanded={expanded}
                  lastPortion={lastPortion}
                  head={head}
                  onSort={(sort) => change({ sort })}
                  onExpand={expand}
                  onOpen={onOpen}
                  onToggle={onToggle}
                  onGrow={onGrow}
                  onGone={onGone}
                />
                <p className="mt-8 text-footnote text-muted-foreground">Base oficial SARA 2 (Ministerio de Salud, 2022), con valores cada 100 g.</p>
              </>
            )}
          </section>
        ) : shelves.length > 0 ? (
          <FoodsShelves
            shelves={shelves}
            shelf={shelf}
            onPick={setPicked}
            onOpen={(group) => change({ group }, "title")}
            className={came.slides ? "foods-arrive" : "animate-fade-in"}
          />
        ) : (
          <p className="foods-empty">Todos los alimentos están fuera de tus planes.</p>
        )}
      </div>
    </div>
  );
}

function groupOptions(pool: readonly FoodItem[]): GroupOption[] {
  return [
    { value: "", label: "Todos los grupos", count: pool.length },
    ...foodSections(pool, "table").map(({ group, foods }) => ({ value: group, label: foodGroupShortLabel(group), count: foods.length })),
  ];
}
