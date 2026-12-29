"use client";

import { useState, type ReactNode } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/primitives/tooltip";

/**
 * Cartel con el nombre del ítem, solo en el rail (sidebar colapsada).
 * Con la sidebar abierta no puede quedar "abierto sin contenido": Radix cierra el tooltip desde su contenido,
 * así que sin él la marca no se limpiaba y al colapsar aparecían juntos los de todos los ítems recorridos.
 */
export function RailTooltip({ enabled, label, children }: { enabled: boolean; label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  if (!enabled && open) setOpen(false);
  return (
    <Tooltip open={enabled && open} onOpenChange={(next) => setOpen(enabled && next)} disableHoverableContent>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}
