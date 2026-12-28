"use client";

// Escribir directo en la hoja: un campo sin caja, con la misma letra que el texto que reemplaza. Un espejo invisible le
// da el tamaño, así la hoja se acomoda mientras se escribe, igual que en el PDF.
import { useEffect, useRef, useState } from "react";

export type InlineTarget = { label: string; value: string; multiline: boolean; required: boolean; maxLength: number; placeholder: string };

/** El contrato no acepta caracteres de control (salvo tabulación y salto de línea): al pegar, se van. */
// eslint-disable-next-line no-control-regex
const clean = (text: string) => text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "");

export function InlineField({ target, caret, onChange, onDone }: {
  target: InlineTarget;
  /** Dónde arranca el cursor; "all" = todo elegido, para escribir encima. */
  caret: number | "all";
  onChange: (text: string) => void;
  /** `empty`: lo dejó vacío. `refocus`: terminó con el teclado, el foco vuelve al bloque. */
  onDone: (result: { empty: boolean; refocus: boolean }) => void;
}) {
  const [text, setText] = useState(target.value);
  const ref = useRef<HTMLTextAreaElement>(null);
  const byKeyboard = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (caret === "all") el.select();
    else el.setSelectionRange(caret, caret);
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <span className={target.multiline ? "relative grid" : "relative inline-grid max-w-full"}>
      <span aria-hidden className="invisible whitespace-pre-wrap [grid-area:1/1] [overflow-wrap:anywhere]">
        {text || target.placeholder}
        {"\u200b"}
      </span>
      <textarea
        ref={ref}
        aria-label={target.label}
        value={text}
        rows={1}
        maxLength={target.maxLength}
        placeholder={target.placeholder}
        spellCheck
        onChange={(e) => {
          const next = clean(target.multiline ? e.target.value : e.target.value.replace(/\n/g, " "));
          setText(next);
          // Vacío no es un valor válido en los obligatorios: se resuelve al terminar.
          if (!target.required || next.trim() !== "") onChange(next);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" || (e.key === "Enter" && (!target.multiline || e.metaKey || e.ctrlKey))) {
            e.preventDefault();
            e.stopPropagation();
            byKeyboard.current = true;
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          // Cambiar de ventana no es terminar.
          if (document.hasFocus() || byKeyboard.current) onDone({ empty: text.trim() === "", refocus: byKeyboard.current });
        }}
        className="absolute inset-0 m-0 block size-full resize-none overflow-hidden whitespace-pre-wrap border-0 bg-transparent p-0 text-inherit outline-none placeholder:text-current placeholder:opacity-40 [overflow-wrap:anywhere]"
        style={{ font: "inherit", letterSpacing: "inherit", textAlign: "inherit", caretColor: "var(--brand)" }}
      />
    </span>
  );
}
