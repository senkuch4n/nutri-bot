"use client";

import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import { Check, Plus } from "lucide-react";
import { foodSearchText, readFoodName, searchFoods, type FoodReading } from "@nutri-bot/core";
import { useFoodCatalog, type CatalogFood } from "@/components/food-catalog";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { cn } from "@/lib/utils";

const MAX_RESULTS = 20;
/** El alto de cada alimento y cuántos se ven. En la tarjeta se abren adentro del campo, que crece con ellos. */
const ROW = 44;
const ROWS = 5;
const LIST_PAD = 8;

export interface PickedIngredient {
  foodId: string | null;
  /** Lo que se escribió, si no es un alimento de la lista. */
  label: string;
}
type Food = CatalogFood & { reading: FoodReading };
type Option = { kind: "food"; food: Food } | { kind: "free" };

const FIELD_CLASS = {
  card: "h-14 w-full bg-transparent px-4 pr-14 text-body-lg placeholder:text-foreground/75 [[data-sheet]_&]:px-3",
  side: "recipe-field recipe-field-brand h-12 w-full rounded-full pl-5 pr-12 text-body placeholder:text-foreground/75",
  line: "recipe-field recipe-field-brand h-9 w-full rounded-xl px-3 text-body placeholder:text-foreground/75",
} as const;

/**
 * El buscador que suma ingredientes a la receta: se escribe, Enter elige y queda listo para el siguiente. Lo que no está en la lista
 * se suma igual, como texto. Combobox de ARIA 1.2, con el mismo teclado que el de la edición (ingredient-food-picker.tsx).
 */
export function IngredientSearch({
  id,
  label,
  placeholder,
  place = "side",
  chosen = null,
  waiting = false,
  invalid,
  describedBy,
  onPick,
  onList,
  onCancel,
}: {
  id: string;
  label: string;
  placeholder: string;
  /** En la tarjeta que pregunta, en el lado blanco o en lugar de un alimento ya sumado. */
  place?: keyof typeof FIELD_CLASS;
  /** Lo que se acaba de elegir, mientras el campo se va. */
  chosen?: string | null;
  /** Los alimentos todavía no llegaron. */
  waiting?: boolean;
  invalid?: boolean;
  describedBy?: string;
  onPick: (picked: PickedIngredient) => void;
  /** Cuánto ocupa la lista cuando se abre adentro del campo. */
  onList?: (height: number) => void;
  /** Escape o salir sin elegir. */
  onCancel?: () => void;
}) {
  const { foods } = useFoodCatalog();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = query.trim();
  // También se encuentran como se los lee: «pechuga de pollo».
  const readable = useMemo(
    () =>
      foods.map((food): Food => {
        const reading = readFoodName(food.name);
        return { ...food, reading, searchText: `${food.searchText} ${foodSearchText(reading.main)}` };
      }),
    [foods],
  );
  const options = useMemo<Option[]>(
    () => (typed && !waiting ? [...searchFoods(readable, typed, MAX_RESULTS).map((food): Option => ({ kind: "food", food })), { kind: "free" }] : []),
    [readable, typed, waiting],
  );
  const shown = open && options.length > 0;
  const loading = open && waiting && typed !== "";
  const optionId = (i: number) => `${listId}-${i}`;
  const inside = place === "card";
  const height = shown ? Math.min(options.length, ROWS) * ROW + LIST_PAD : loading ? ROW + LIST_PAD : 0;
  useEffect(() => onList?.(height), [onList, height]);

  function pick(option: Option) {
    setQuery("");
    setOpen(false);
    onPick(option.kind === "food" ? { foodId: option.food.id, label: "" } : { foodId: null, label: typed.charAt(0).toLocaleUpperCase("es") + typed.slice(1) });
  }
  function move(to: number) {
    setActive(to);
    document.getElementById(optionId(to))?.scrollIntoView({ block: "nearest" });
  }
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      // Sin nada escrito tampoco guarda la receta: acá Enter es sumar.
      e.preventDefault();
      if (shown && !e.nativeEvent.isComposing) pick(options[active]!);
    } else if (shown && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      move((active + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    } else if (e.key === "Escape" && (shown || loading || onCancel)) {
      e.preventDefault();
      setOpen(false);
      onCancel?.();
    }
  }

  const Icon = chosen === null ? Plus : Check;
  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-label={label}
        // También mientras busca: Escape cierra eso y no el modal.
        aria-expanded={shown || loading}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={shown ? optionId(active) : undefined}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={200}
        placeholder={placeholder}
        value={chosen ?? query}
        readOnly={chosen !== null}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          onCancel?.();
        }}
        onKeyDown={onKeyDown}
        className={cn("outline-none", FIELD_CLASS[place])}
      />
      {/* A la derecha: así lo que se escribe empieza donde empieza todo lo demás. */}
      {place === "line" ? null : (
        <Icon
          key={chosen === null ? "sumar" : "listo"}
          aria-hidden
          strokeWidth={1.75}
          className={cn("pointer-events-none absolute size-5 text-[var(--brand)]", inside ? "right-5 top-[1.125rem] [[data-sheet]_&]:right-4" : "right-4 top-3.5")}
        />
      )}
      {shown || loading ? (
        <div
          className={cn(
            "recipe-options [container-type:inline-size]",
            inside
              ? "p-1"
              : "absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-3xl bg-popover p-2 text-popover-foreground shadow-float more-contrast:border more-contrast:border-input",
          )}
        >
          {loading ? <p className="flex h-11 items-center px-3 text-body text-foreground/75 [[data-sheet]_&]:px-2">Buscando…</p> : null}
          <ul
            id={listId}
            role="listbox"
            aria-label="Alimentos"
            className="overflow-auto overscroll-contain [scrollbar-width:thin]"
            style={{ maxHeight: inside ? `min(${ROWS * ROW}px, calc(var(--card-room, 100vh) - ${LIST_PAD}px))` : `min(${ROWS * ROW + 22}px, var(--list-room, 100vh))` }}
          >
            {options.map((option, i) => (
              <li
                key={option.kind === "food" ? option.food.id : "libre"}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(option);
                }}
                onMouseMove={() => setActive(i)}
                className={cn(
                  "flex h-11 cursor-pointer items-center gap-3 px-3 text-body",
                  inside ? "rounded-xl [[data-sheet]_&]:px-2" : "rounded-2xl",
                  i === active && "bg-[var(--brand-soft)]",
                )}
              >
                {option.kind === "food" ? (
                  <>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="font-medium">{option.food.reading.main}</span>
                      {option.food.reading.rest ? <span className="text-foreground/75"> {option.food.reading.rest}</span> : null}
                      {option.food.source === "PROPIO" ? <span className="text-foreground/75"> · Propio</span> : null}
                      <span className="sr-only">, {foodGroupShortLabel(option.food.group)}</span>
                    </span>
                    {option.food.kcalPer100 === undefined ? null : (
                      <span className="hidden shrink-0 text-subheadline tabular-nums text-foreground/75 [@container_(min-width:20rem)]:inline">
                        {Math.round(option.food.kcalPer100)} kcal en 100 g
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate">Agregar «{typed}»</span>
                    <span className="shrink-0 text-subheadline text-foreground/75">sin kcal</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <span role="status" className="sr-only">
        {shown ? (options.length === 1 ? "Ningún alimento coincide" : `${options.length - 1} alimentos`) : null}
      </span>
    </div>
  );
}
