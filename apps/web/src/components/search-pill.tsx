"use client";

import { useRef, type RefObject } from "react";
import { Search, X } from "lucide-react";
import { Input, cn, filledSurfaceClass } from "@/components/ui";

/** Buscador en píldora: Escape o la cruz lo vacían. */
export function SearchPill({
  value,
  onChange,
  label,
  clearLabel,
  className,
  inputRef: outerRef,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Texto de ayuda y nombre accesible. */
  label: string;
  clearLabel: string;
  className?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const ownRef = useRef<HTMLInputElement>(null);
  const inputRef = outerRef ?? ownRef;
  return (
    <div role="search" className={cn("relative", className)}>
      <Search
        className="pointer-events-none absolute left-4 top-1/2 z-10 size-[1.125rem] -translate-y-1/2 text-muted-foreground"
        strokeWidth={1.75}
        aria-hidden
      />
      <Input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onChange("");
        }}
        aria-label={label}
        placeholder={label}
        className={cn(
          filledSurfaceClass,
          "h-11 rounded-full border-transparent pl-11 pr-11",
          "[&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-decoration]:appearance-none",
        )}
      />
      {value !== "" ? (
        <button
          type="button"
          aria-label={clearLabel}
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          className="absolute right-0 top-0 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors duration-hover hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
