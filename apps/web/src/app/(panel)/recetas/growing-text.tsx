"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/** Un texto que se escribe donde se va a leer: crece con lo que tiene. La letra es la de `className`, también en pantallas táctiles
 *  (ahí globals.css la lleva a 16 px en todos los campos). */
export function GrowingText({ value, className, placeholder, ...props }: Omit<ComponentProps<"textarea">, "value"> & { value: string }) {
  return (
    <span className={cn("recipe-field relative grid overflow-clip", className)}>
      {/* El último carácter es un espacio de ancho cero: un renglón recién empezado también ocupa lugar. */}
      <span aria-hidden className="invisible whitespace-pre-wrap break-words [grid-area:1/1]">
        {(value || placeholder) + "​"}
      </span>
      <textarea
        rows={1}
        value={value}
        placeholder={placeholder}
        className="h-full w-0 min-w-full resize-none overflow-hidden break-words bg-transparent p-0 outline-none [grid-area:1/1] placeholder:text-muted-foreground"
        style={{ font: "inherit", letterSpacing: "inherit" }}
        {...props}
      />
    </span>
  );
}
