"use client";

import { ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { whole } from "./food-row";

export interface GroupOption {
  /** "" = todos. */
  value: string;
  label: string;
  count: number;
}

/** En qué grupo se busca: un texto del encabezado que abre la lista. */
export function FoodsGroupMenu({ value, options, onChange }: { value: string; options: readonly GroupOption[]; onChange: (group: string) => void }) {
  const text = options.find((o) => o.value === value)?.label ?? "Todos los grupos";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Grupo: ${text}`} className="foods-link">
          <span className="truncate">{text}</span>
          <ChevronDown className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={8} className="max-h-[min(38rem,80dvh)] w-[19rem] max-w-[calc(100vw-2.5rem)] rounded-3xl p-2">
        <DropdownMenuRadioGroup aria-label="Grupo" value={value} onValueChange={onChange}>
          {options.map((o) => (
            <DropdownMenuRadioItem
              key={o.value}
              value={o.value}
              // Lo elegido se marca con el tono de la marca, sin el punto de la primitiva.
              className="h-10 justify-between rounded-2xl px-4 pl-4 data-[state=checked]:bg-[var(--brand-soft)] data-[state=checked]:font-medium data-[state=checked]:text-[var(--brand)] [&>span:first-child]:hidden"
            >
              <span className="min-w-0 truncate">{o.label}</span>
              <span className="tabular-nums opacity-60">{whole.format(o.count)}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
