"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { Weekday } from "@nutri-bot/core";
import { setMeasureItemQtyAction } from "@/app/(panel)/food-measure-actions";
import { applyEdit, type TemplateItem, type TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { setRecipeItemPortionsAction } from "@/app/(panel)/recipe-picker-actions";
import { notify } from "@/lib/notify";
import { useTrackSave } from "@/lib/track-save";
import { useMenuOwner } from "./menu-owner";

/** Las comidas con lo que se está cambiando: una cantidad o un alimento que se quita se ven ya; si el servidor no lo acepta, vuelven. */
export function useMealEdits(stored: TemplateMeal[]) {
  const owner = useMenuOwner();
  const track = useTrackSave();
  const [meals, showEdit] = useOptimistic(stored, applyEdit);
  const [, startEdit] = useTransition();
  const quantities = useLatest((item, quantity) => {
    const target = { kind: owner.kind, ownerId: owner.id, itemId: item.id };
    return item.recipe ? setRecipeItemPortionsAction({ ...target, portions: quantity }) : setMeasureItemQtyAction({ ...target, qty: quantity });
  });

  function changeQuantity(item: TemplateItem, quantity: number) {
    startEdit(async () => {
      showEdit({ kind: "quantity", itemId: item.id, quantity });
      await quantities.save(item, quantity);
    });
  }

  function removeItem(itemId: string) {
    startEdit(async () => {
      showEdit({ kind: "remove", itemId });
      // Lo que faltaba guardar de su cantidad ya no importa.
      const removal = quantities.drop(itemId);
      const form = new FormData();
      form.set("itemId", itemId);
      form.set(owner.field, owner.id);
      const result = await track(owner.deleteItem(form).then(() => ({ ok: true as const })));
      if (result.ok) return;
      removal.undo();
      notify.error("No se pudo quitar. Probá de nuevo.");
    });
  }

  return { meals, changeQuantity, removeItem };
}

/**
 * Tocando «+» varias veces seguidas se guarda de a una: mientras una está en camino solo cuenta la última. Todas esperan a que quede
 * guardada, y si no se puede se avisa una vez.
 */
function useLatest(send: (item: TemplateItem, quantity: number) => Promise<{ ok: true } | { ok: false; error: string }>) {
  const track = useTrackSave();
  const going = useRef(new Map<string, { latest: number; saved: Promise<void> }>());
  const dropped = useRef(new Map<string, (() => void) | null>());
  const save = (item: TemplateItem, quantity: number): Promise<void> => {
    const now = going.current.get(item.id);
    if (now) {
      now.latest = quantity;
      return now.saved;
    }
    const next = { latest: quantity, saved: Promise.resolve() };
    const untilLatest = async () => {
      for (;;) {
        const sent = next.latest;
        const result = await send(item, sent);
        if (dropped.current.has(item.id)) {
          if (!result.ok || next.latest !== sent) dropped.current.set(item.id, () => void save(item, next.latest));
          return { ok: true as const };
        }
        if (!result.ok || next.latest === sent) return result;
      }
    };
    going.current.set(item.id, next);
    next.saved = track(untilLatest()).then((result) => {
      going.current.delete(item.id);
      if (!result.ok) notify.error(result.error);
    });
    return next.saved;
  };
  return {
    save,
    /** Se quita el alimento; `undo` si al final no se pudo, y guarda la cantidad que había quedado. */
    drop(itemId: string) {
      dropped.current.set(itemId, null);
      return {
        undo() {
          const resume = dropped.current.get(itemId);
          dropped.current.delete(itemId);
          resume?.();
        },
      };
    },
  };
}

/** Lleva a una comida: la trae a la vista y deja el foco en su «Agregar», o lo abre. `goToNext`: a la próxima que aparezca. */
export function useGoToMeal(meals: readonly TemplateMeal[], day: Weekday | null, leaveWeek: (() => void) | null) {
  const [target, setTarget] = useState<{ id: string; open: boolean } | null>(null);
  const known = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    const added = known.current && meals.find(({ id }) => !known.current!.has(id));
    if (!added) return;
    known.current = null;
    setTarget({ id: added.id, open: false });
    leaveWeek?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo cuando aparece una comida.
  }, [meals]);
  useEffect(() => {
    if (!target) return;
    const meal = document.getElementById(`meal-${target.id}`);
    const add = meal?.querySelector<HTMLButtonElement>("[data-add-to-meal]");
    if (!meal || !add) return;
    setTarget(null);
    if (target.open) return add.click();
    meal.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    add.focus({ preventScroll: true });
  }, [target, day, meals]);
  return {
    goTo: (id: string | null, open = false) => setTarget(id === null ? null : { id, open }),
    goToNext: () => {
      known.current = new Set(meals.map(({ id }) => id));
    },
  };
}
