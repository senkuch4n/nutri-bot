"use client";

import { useEffect, type RefObject } from "react";
import { isShortcut } from "../recetas/held-press";

/** Lo que importa de una tecla. */
export type TypedKey = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "isComposing" | "keyCode" | "defaultPrevented">;
interface Focused {
  tagName: string;
  type?: string;
  isContentEditable?: boolean;
}

/** Los `<input>` en los que no se escribe. */
const NOT_TEXT = new Set(["range", "checkbox", "radio", "button", "submit", "reset", "file", "color", "image"]);

function isEditable(el: Focused | null): boolean {
  if (!el) return false;
  if (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "SELECT") return true;
  return el.tagName === "INPUT" && !NOT_TEXT.has(el.type ?? "text");
}

/**
 * Qué hace el buscador con una tecla que se apretó en otro lado: `write` si es algo que se escribe, `focus` si es la barra, que solo
 * lleva a él. El espacio no: aprieta el botón que tiene el foco.
 */
export function typingInto(e: TypedKey, focused: Focused | null, overlay: boolean): "write" | "focus" | null {
  if (e.defaultPrevented || overlay || isShortcut(e) || isEditable(focused)) return null;
  // 229: el teclado está componiendo un carácter.
  if (e.isComposing || e.keyCode === 229) return null;
  if (e.key === "/") return "focus";
  return e.key !== " " && [...e.key].length === 1 ? "write" : null;
}

/** Lo que se abre por encima. La lista de alimentos también es un `listbox`, pero es la pantalla. */
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]:not([data-foods]), dialog[open]';

/**
 * Escribir en cualquier parte de la pantalla es buscar. Solo se muda el foco: el navegador escribe la letra en el campo que lo
 * recibe, así no se pierde ninguna. Responde a una tecla y nunca al llegar: en el celular no abre el teclado.
 */
export function useTyping(input: RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = input.current;
      const does = typingInto(e, document.activeElement as HTMLElement | null, document.querySelector(OVERLAY) !== null);
      if (!does || !el) return;
      if (does === "focus") e.preventDefault();
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [input]);
}
