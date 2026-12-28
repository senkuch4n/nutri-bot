"use client";

import { useId, type KeyboardEvent, type Ref } from "react";
import { cn } from "@/components/ui";

/** Para que un renglón vacío al final también tenga alto. */
const ZERO_WIDTH = "\u200b";

/**
 * Un texto que se escribe en el mismo lugar donde se lee: con su tipografía, y crece con lo que se escribe sin que nada salte (una copia
 * invisible le da el alto). Enter termina, o baja de renglón si es `multiline`; Escape lo deja como estaba.
 */
export function InlineText({ ref, label, value, onChange, onFocus, onDone, onCancel, multiline = false, quiet = false, maxLength, placeholder, error, className }: {
  ref?: Ref<HTMLTextAreaElement>;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onFocus: () => void;
  onDone: () => void;
  onCancel: () => void;
  multiline?: boolean;
  /** Sin fondo hasta que se lo apunta o se lo enfoca. */
  quiet?: boolean;
  maxLength: number;
  placeholder?: string;
  error?: string | null;
  className?: string;
}) {
  const errorId = useId();
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      event.currentTarget.blur();
    } else if (event.key === "Enter" && (!multiline || event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.currentTarget.blur();
    }
  }
  return (
    <>
      <span className={cn("inline-text", className)}>
        <span aria-hidden data-tool className={cn("inline-plate", quiet && "inline-plate-quiet")} />
        <span aria-hidden data-sizer className="invisible">{(value || placeholder || "") + ZERO_WIDTH}</span>
        <textarea
          ref={ref}
          rows={1}
          aria-label={label}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          enterKeyHint={multiline ? undefined : "done"}
          onChange={(event) => onChange(multiline ? event.target.value : event.target.value.replace(/\s*\n\s*/g, " "))}
          onFocus={onFocus}
          onBlur={onDone}
          onKeyDown={onKeyDown}
        />
      </span>
      {error ? <p id={errorId} role="alert" className="mt-2 animate-fade-in text-callout text-destructive">{error}</p> : null}
    </>
  );
}
