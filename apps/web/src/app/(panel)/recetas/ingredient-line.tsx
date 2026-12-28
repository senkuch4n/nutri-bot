"use client";

import { useRef, useState, type KeyboardEvent, type Ref } from "react";
import Link from "next/link";
import { Ellipsis, X } from "lucide-react";
import { m } from "motion/react";
import { computeItemMacros, householdForGrams, readFoodName } from "@nutri-bot/core";
import type { RecipeCatalogFood } from "@nutri-bot/db/domain";
import { useFoodCatalog } from "@/components/food-catalog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { GrowingText } from "./growing-text";
import { IngredientSearch } from "./ingredient-search";
import { parseNumber, type Row } from "./recipe-form";
import { whole } from "./panel-number";

const quietButton =
  "press relative grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground touch-target hover:bg-overlay-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--brand)] [&_svg]:size-4";
const itemClass = "h-10 rounded-2xl px-4";
/** Lo que solo hace falta al acercarse. Con el dedo no hay cómo acercarse: ahí está siempre. */
const onApproach =
  "transition-opacity duration-hover [@media(hover:hover)]:opacity-0 group-hover/line:opacity-100 group-focus-within/line:opacity-100 has-[[data-state=open]]:opacity-100";

/** Lo que se lee de un renglón: el nombre que le puso la persona o, si no, el del alimento dicho en voz alta. */
export function readRow(row: Pick<Row, "label">, food: { name: string } | null) {
  const label = row.label.trim();
  return label || !food ? { main: label, rest: "" } : readFoodName(food.name);
}

/** Un ingrediente como se lee en la receta abierta: la cantidad, la medida y abajo el nombre. Acá, además, se escriben. */
export function IngredientLine({
  ref,
  row,
  index,
  count,
  food,
  error,
  onChange,
  onMove,
  onRemove,
  onDone,
  onCreateFood,
}: {
  ref?: Ref<HTMLLIElement>;
  row: Row;
  index: number;
  count: number;
  food: RecipeCatalogFood | null;
  error?: string;
  onChange: (patch: Partial<Row>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  /** Enter en una cantidad: a sumar el siguiente. */
  onDone: () => void;
  onCreateFood: () => void;
}) {
  const id = (part: string) => `ing-${row.key}-${part}`;
  const { measuresFor } = useFoodCatalog();
  const [changing, setChanging] = useState(false);
  /** Lo que hay que enfocar cuando el menú termina de cerrarse. */
  const next = useRef<string | null>(null);
  const grams = parseNumber(row.grams) ?? null;
  const kcal = food && !row.noQuantity && grams !== null && grams > 0 ? computeItemMacros(food, grams).kcal : null;
  const writing = !food || row.showLabel || row.label.trim() !== "";
  const said = readRow(row, food);
  const name = said.main || "ingrediente";
  const errorId = id("error");
  /** A gusto no lleva cantidad ni medida, pero lo que se había escrito vuelve si se lo saca. */
  const toTaste = { noQuantity: true };
  const describedBy = error ? errorId : undefined;
  const bare = !row.noQuantity && row.grams.trim() === "";
  const focusSoon = (part: string) => requestAnimationFrame(() => document.getElementById(id(part))?.focus());
  const enter = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    onDone();
  };
  /** La medida que dicen estos gramos, de las cargadas en el alimento. Lo que escribió la persona no se toca. */
  const householdOf = (g: number | null, foodId: string | null) =>
    row.ownHousehold ? row.household : ((foodId ? householdForGrams(g, measuresFor(foodId)) : null) ?? "");

  return (
    <m.li
      ref={ref}
      layout="position"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.1 } }}
      transition={springs.standard}
      aria-label={`Ingrediente ${index + 1}: ${name}`}
      className="group/line relative min-w-0"
    >
      <div className="flex min-h-7 flex-wrap items-baseline gap-x-2.5 gap-y-1 pr-[4.25rem]">
        {row.noQuantity ? (
          <button
            type="button"
            id={id("grams")}
            onClick={() => {
              onChange({ noQuantity: false });
              focusSoon("grams");
            }}
            aria-label={`${name} va a gusto. Poner los gramos`}
            className="recipe-field -ml-2 rounded-xl px-2 text-title-2 font-normal text-muted-foreground"
          >
            a gusto
          </button>
        ) : (
          <label data-empty={bare || undefined} className="recipe-field recipe-amount -ml-2 -mr-1 inline-flex cursor-text items-baseline gap-1 rounded-xl px-2">
            <input
              id={id("grams")}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="next"
              maxLength={9}
              aria-label={`Gramos de ${name}`}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={describedBy}
              value={row.grams}
              onChange={(e) => {
                const text = e.target.value;
                onChange({ grams: text, household: householdOf(parseNumber(text) ?? null, row.foodId) });
              }}
              onKeyDown={enter}
              className="min-w-0 bg-transparent text-title-2 font-medium tabular-nums outline-none"
              style={{ fontSize: "1.375rem", width: `${Math.max(2, row.grams.length) + 0.1}ch` }}
            />
            <span aria-hidden className="text-callout text-muted-foreground">
              g
            </span>
          </label>
        )}
        {row.noQuantity ? null : (
          <GrowingText
            id={id("household")}
            aria-label={`Medida casera de ${name}`}
            autoComplete="off"
            maxLength={120}
            placeholder="Medida casera"
            value={row.household}
            onChange={(e) => {
              onChange({ household: e.target.value.replace(/\n/g, " "), ownHousehold: true });
            }}
            onKeyDown={enter}
            className={cn("recipe-measure inline-grid", row.household ? null : "recipe-measure-empty")}
          />
        )}
      </div>

      {changing ? (
        <IngredientSearch
          id={id("food")}
          label={`Otro alimento en lugar de ${name}`}
          placeholder={name}
          place="line"
          onPick={(picked) => {
            onChange({ ...picked, household: householdOf(grams, picked.foodId) });
            setChanging(false);
            focusSoon("grams");
          }}
          onCancel={() => setChanging(false)}
        />
      ) : (
        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          {writing ? (
            <GrowingText
              id={id("food")}
              autoComplete="off"
              maxLength={200}
              aria-label={food ? `Cómo se lee ${food.name} en la receta` : "Ingrediente"}
              aria-invalid={(Boolean(error) && !food && !row.label.trim()) || undefined}
              aria-describedby={describedBy}
              placeholder={food ? readFoodName(food.name).main : "Pan rallado"}
              value={row.label}
              onChange={(e) => onChange({ label: e.target.value.replace(/\n/g, " ") })}
              onKeyDown={enter}
              className="-mx-2 rounded-lg px-2 text-body"
            />
          ) : (
            <p className="min-w-0 break-words text-body">
              {said.main}
              {said.rest ? <span className="text-muted-foreground"> {said.rest}</span> : null}
            </p>
          )}
          {bare ? (
            <button type="button" onClick={() => onChange(toTaste)} className="recipe-link !py-0">
              va a gusto
            </button>
          ) : null}
        </div>
      )}
      {error ? (
        <p id={errorId} className="mt-1 text-footnote text-destructive">
          {error}
        </p>
      ) : null}

      <div className={cn("absolute right-0 top-0 flex", onApproach)}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" aria-label={`Más acciones de ${name}`} className={quietButton}>
              <Ellipsis aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            sideOffset={6}
            className="w-60 rounded-3xl p-2"
            onCloseAutoFocus={(e) => {
              if (!next.current) return;
              e.preventDefault();
              document.getElementById(next.current)?.focus();
              next.current = null;
            }}
          >
            {kcal === null ? null : <DropdownMenuLabel className="px-4 text-callout font-normal text-muted-foreground">Suma {whole.format(kcal)} kcal</DropdownMenuLabel>}
            <DropdownMenuItem
              className={itemClass}
              onSelect={() => {
                setChanging(true);
                next.current = id("food");
              }}
            >
              Cambiar el alimento
            </DropdownMenuItem>
            {writing ? null : (
              <DropdownMenuItem
                className={itemClass}
                onSelect={() => {
                  onChange({ showLabel: true });
                  next.current = id("food");
                }}
              >
                Cambiar cómo se lee
              </DropdownMenuItem>
            )}
            <DropdownMenuItem
              className={itemClass}
              onSelect={() => {
                onChange(row.noQuantity ? { noQuantity: false } : toTaste);
                next.current = id("grams");
              }}
            >
              {row.noQuantity ? "Poner los gramos" : "Va a gusto"}
            </DropdownMenuItem>
            {food ? null : (
              <DropdownMenuItem asChild className={itemClass}>
                <Link href="/alimentos/nuevo" target="_blank" rel="noopener" onClick={onCreateFood}>
                  Crear como alimento<span className="sr-only"> (se abre en otra pestaña)</span>
                </Link>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem className={itemClass} disabled={index === 0} onSelect={() => onMove(-1)}>
              Subir
            </DropdownMenuItem>
            <DropdownMenuItem className={itemClass} disabled={index === count - 1} onSelect={() => onMove(1)}>
              Bajar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button type="button" aria-label={`Quitar ${name}`} onClick={onRemove} className={quietButton}>
          <X aria-hidden />
        </button>
      </div>
    </m.li>
  );
}
