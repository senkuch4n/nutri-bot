"use client";

import { useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { isShortcut } from "./held-press";

const KEYS = new Set(["Tab", "Enter", " ", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);

/** Una tecla con la que se recorre o se aprieta. Un modificador suelto, un atajo o escribir no dicen que se use el teclado. */
export function isKeyboardMove(e: { key: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean }): boolean {
  return KEYS.has(e.key) && !isShortcut(e);
}

/**
 * El anillo de foco cuando el foco lo mueve la pantalla y no la persona. El navegador lo muestra si antes hubo cualquier tecla, hasta
 * un atajo; acá, solo si lo que lo movió fue el teclado, o apenas se lo empieza a usar. Lo esconde `data-quiet-focus` (globals.css).
 */
export function useFocusRing() {
  const keyboard = useRef(false);
  const acted = useRef(false);
  const quiet = useRef<HTMLElement | null>(null);

  function hush(el: HTMLElement | null) {
    quiet.current?.removeAttribute("data-quiet-focus");
    quiet.current = el;
    el?.setAttribute("data-quiet-focus", "");
  }

  useEffect(() => {
    // En captura: antes que quien responde a la tecla o al clic.
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isKeyboardMove(e)) return;
      keyboard.current = true;
      hush(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      keyboard.current = false;
      const bars = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-bars]") : null;
      if (bars) hush(bars);
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, []);

  return useRef({
    /** Se pidió abrir o cerrar desde la pantalla. Sin esto (Atrás, un enlace) el foco se mueve sin anillo. */
    act() {
      acted.current = keyboard.current;
    },
    move(el: HTMLElement | null | undefined) {
      hush(acted.current ? null : (el ?? null));
      acted.current = false;
      el?.focus({ preventScroll: true });
    },
  }).current;
}

/**
 * En un campo de texto el navegador muestra el anillo siempre, también con un clic. Marca `data-tabbing` en `root` solo mientras se
 * recorre con Tab: ahí el anillo dice dónde se está; con el mouse o el dedo ya lo dice el cursor (globals.css, .recipe-composer).
 */
export function useTabbing(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Tab" && isKeyboardMove(e)) root.current?.setAttribute("data-tabbing", "");
    };
    const onPointerDown = () => root.current?.removeAttribute("data-tabbing");
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [root]);
}

const FOCUSABLE = "a[href], button, input, select, textarea, [tabindex]";
/** Lo que recibe el foco ahora, en orden: sin lo inerte, lo escondido ni lo que se recorre con flechas. */
function reachable(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert]") && el.checkVisibility({ visibilityProperty: true }),
  );
}
/** Tab da la vuelta adentro de `root`. Radix cuenta también lo inerte: con una parte tapada, el último nunca es el último. */
export function cycleTab(e: ReactKeyboardEvent<HTMLElement>) {
  if (e.key !== "Tab" || e.altKey || e.ctrlKey || e.metaKey || !e.currentTarget.contains(e.target as Node)) return;
  const all = reachable(e.currentTarget);
  const at = all.indexOf(document.activeElement as HTMLElement);
  const next = e.shiftKey ? (at <= 0 ? all[all.length - 1] : null) : at === all.length - 1 ? all[0] : null;
  if (!next) return;
  e.preventDefault();
  e.stopPropagation();
  next.focus();
}
