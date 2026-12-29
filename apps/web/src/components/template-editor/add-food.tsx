"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { Weekday } from "@nutri-bot/core";
import type { TemplateItem, TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { MorphModal } from "@/components/morph-modal";
import { SegmentedControl } from "@/components/segmented-control";
import { Button, cn } from "@/components/ui";
import { AddItem, type AddSession } from "./add-item";
import { AddRecipe } from "./add-recipe";

/** Acción secundaria de lo que se está editando: gris hasta que se la apunta. En el teléfono, 44 px. */
export const QUIET_BUTTON =
  "rounded-full px-2.5 text-muted-foreground hover:bg-overlay-hover hover:text-foreground max-md:h-11 more-contrast:text-foreground";

type Adding = "food" | "recipe";

/** Sumar algo a una comida: el botón se transforma en un modal donde se elige un alimento (o un texto) o una receta. */
export function AddFood({ meal, items, day, weekday, where, kcal, onAddRecipe }: {
  meal: TemplateMeal;
  /** Lo que se ve de la comida (el día elegido). */
  items: readonly TemplateItem[];
  /** Día elegido de una semana; null si el menú es un solo día. */
  day: Weekday | null;
  weekday: string;
  where: string;
  /** Lo que suma hoy; null si no se puede decir cuánto quedaría. */
  kcal: number | null;
  /** Si las recetas se eligen en otro lado (un plan, contra su objetivo): tienen su propio botón. */
  onAddRecipe?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<Adding>("food");
  // Las recetas se piden recién cuando se las mira.
  const [sawRecipes, setSawRecipes] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const inMeal = useMemo(() => items.flatMap(({ foodId }) => foodId ?? []), [items]);
  const panelRef = useRef<HTMLDivElement>(null);
  /** Cada vez que se abre es una sesión nueva. Al cerrarlo a propósito lo escrito se deja: no hay nada que avisar. */
  const [session, setSession] = useState<AddSession>({ id: 0, isOpen: false });
  const show = (next: Adding) => {
    if (next === "recipe") setSawRecipes(true);
    setAdding(next);
  };
  const start = () => {
    // Safari no enfoca un botón al tocarlo, y al cerrar el foco vuelve ahí.
    button?.focus({ preventScroll: true });
    setSession({ id: session.id + 1, isOpen: true });
    setAdding("food");
    setSawRecipes(false);
    setOpen(true);
  };
  const close = () => {
    session.isOpen = false;
    setOpen(false);
  };
  const focusField = () =>
    panelRef.current?.querySelector<HTMLInputElement>("[data-add-panel]:not([hidden]) input:not([type=hidden])")?.focus({ preventScroll: true });
  // Al pasar de una opción a otra; al abrir lo hace el modal.
  useEffect(focusField, [adding]);

  return (
    <div data-tool className="-ml-2.5 flex flex-wrap pt-0.5">
      <Button
        ref={setButton}
        data-add-to-meal
        type="button"
        variant="ghost"
        aria-label={`Agregar a ${where}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={start}
        className={QUIET_BUTTON}
      >
        <Plus aria-hidden />
        {onAddRecipe ? "Alimento" : "Agregar"}
      </Button>
      {onAddRecipe ? (
        <Button type="button" variant="ghost" aria-label={`Agregar una receta a ${where}`} aria-haspopup="dialog" onClick={onAddRecipe} className={QUIET_BUTTON}>
          <Plus aria-hidden />
          Receta
        </Button>
      ) : null}
      <MorphModal open={open} onClose={close} origin={button} title={`Agregar a ${where}`} onOpenAutoFocus={focusField} className="w-[min(100%,40rem)] [--tall:39rem]">
        <div key={session.id} ref={panelRef} className={cn("flex min-h-0 flex-1 flex-col pt-3", !onAddRecipe && "[--cloud:17rem]")}>
          {onAddRecipe ? null : (
            <SegmentedControl
              aria-label="Qué agregar"
              value={adding}
              onValueChange={show}
              options={[{ value: "food", label: "Alimento" }, { value: "recipe", label: "Receta" }]}
              className="relative z-[1] mb-2 shrink-0 self-start max-md:h-11"
            />
          )}
          {/* Quedan armados: pasar de uno al otro no borra lo elegido. */}
          <AddItem mealId={meal.id} weekday={weekday} where={where} kcal={kcal} inMeal={inMeal} session={session} hidden={adding !== "food"} onShow={() => show("food")} />
          {sawRecipes ? <AddRecipe meal={meal} day={day} hidden={adding !== "recipe"} /> : null}
        </div>
      </MorphModal>
    </div>
  );
}
