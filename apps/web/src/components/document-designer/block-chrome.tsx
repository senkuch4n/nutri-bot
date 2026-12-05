"use client";

// HU-032a-2 (SDD 8.3, frame 9:2092): marco de un bloque en el lienzo. El bloque es un elemento
// enfocable (role="button", aria-roledescription="bloque") que se arrastra con el puntero o con el
// teclado (Espacio → flechas → Espacio, KeyboardSensor de dnd-kit). La barra de acciones (Mover arriba,
// Mover abajo, Duplicar, Eliminar) es HERMANA del bloque, no hija: así Espacio/Enter en un botón no
// empieza un arrastre.
import type { ReactNode } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { useReducedMotion } from "motion/react";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, Copy, GripVertical, Trash2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/primitives/tooltip";
import { cn } from "@/lib/utils";

export type BlockChromeActions = {
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onDuplicate: (() => void) | null;
  onRemove: () => void;
};

function ToolbarButton({ label, onClick, children, destructive }: { label: string; onClick: (() => void) | null; children: ReactNode; destructive?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          disabled={!onClick}
          onClick={(e) => {
            e.stopPropagation();
            onClick?.();
          }}
          className={cn(
            "grid size-7 place-items-center rounded-md text-foreground press-none transition-colors duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-30",
            destructive && "text-destructive",
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function BlockChrome({
  id,
  label,
  selected,
  onSelect,
  actions,
  children,
}: {
  id: string;
  label: string;
  selected: boolean;
  onSelect: () => void;
  actions: BlockChromeActions;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  // Movimiento reducido: los bloques se reacomodan sin deslizarse.
  const reduced = useReducedMotion();
  return (
    <div
      ref={setNodeRef}
      data-block-id={id}
      className={cn("group/block relative", isDragging && "z-10")}
      style={{ transform: CSS.Translate.toString(transform), transition: reduced ? undefined : transition }}
    >
      {selected ? (
        <div
          role="toolbar"
          aria-label={`Acciones de ${label}`}
          className="absolute -top-9 right-0 z-20 flex items-center gap-0.5 rounded-lg bg-background p-0.5 shadow-float ring-1 ring-black/5"
        >
          <span className="flex items-center gap-1 px-1.5 text-caption font-medium text-muted-foreground">
            <GripVertical className="size-3.5" aria-hidden />
            {label}
          </span>
          <ToolbarButton label="Mover arriba" onClick={actions.onMoveUp}>
            <ArrowUp className="size-4" aria-hidden />
          </ToolbarButton>
          <ToolbarButton label="Mover abajo" onClick={actions.onMoveDown}>
            <ArrowDown className="size-4" aria-hidden />
          </ToolbarButton>
          <ToolbarButton label="Duplicar" onClick={actions.onDuplicate}>
            <Copy className="size-4" aria-hidden />
          </ToolbarButton>
          <ToolbarButton label="Eliminar" onClick={actions.onRemove} destructive>
            <Trash2 className="size-4" aria-hidden />
          </ToolbarButton>
        </div>
      ) : null}
      <div
        {...attributes}
        {...listeners}
        role="button"
        tabIndex={0}
        aria-roledescription="bloque"
        aria-label={label}
        aria-pressed={selected}
        onFocus={onSelect}
        onClick={onSelect}
        className={cn(
          "relative cursor-grab select-none rounded-[3px] outline-none transition-shadow duration-hover active:cursor-grabbing",
          "[@media(hover:hover)]:hover:ring-1 [@media(hover:hover)]:hover:ring-primary/40",
          "focus-visible:ring-2 focus-visible:ring-ring",
          selected && "ring-2 ring-primary",
          isDragging && "opacity-60 shadow-float",
        )}
      >
        {children}
      </div>
    </div>
  );
}
