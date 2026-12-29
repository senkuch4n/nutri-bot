"use client";

// Un bloque en la hoja. Se elige con un toque, se arrastra desde cualquier parte y, si tiene un texto propio, con otro
// toque (o Enter) se escribe ahí mismo. Lo que se puede agrandar tiene manijas. Las acciones están en la barra de arriba
// (block-toolbar.tsx): alrededor del bloque no hay nada que tape la hoja.
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import { m } from "motion/react";
import { GripVertical } from "lucide-react";
import type { DesignAlign } from "@nutri-bot/core/document-design";
import { blockHeightPt, imageWidthPct } from "@/lib/document-design/canvas-geometry";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Qué medida cambia la manija. */
export type BlockResize = { kind: "width"; value: number; align: DesignAlign } | { kind: "height"; value: number; min: number; max: number };
export type BlockDragData = { kind: "block"; id: string };

export type BlockChromeProps = {
  id: string;
  label: string;
  selected: boolean;
  /** Se está escribiendo en este bloque. */
  editing: boolean;
  /** Hay un arrastre en curso: la hoja se queda quieta y se marca el hueco. */
  dragging: boolean;
  scale: number;
  /** Cambia cuando cambia el orden de los bloques: solo ahí se deslizan a su lugar. */
  order: string;
  resize: BlockResize | null;
  onSelect: () => void;
  /** Escribir en la hoja, desde la letra que se tocó. `null` si el bloque no tiene un texto propio. */
  onEdit: ((caret: number | null) => void) | null;
  onResize: (value: number, gesture: string) => void;
};

/** En qué letra cayó el toque. `null` si no se sabe (el cursor va al final). */
function caretAt(x: number, y: number): number | null {
  const position = document.caretPositionFromPoint?.(x, y);
  if (position) return position.offsetNode.nodeType === Node.TEXT_NODE ? position.offset : null;
  const range = document.caretRangeFromPoint?.(x, y);
  return range?.startContainer.nodeType === Node.TEXT_NODE ? range.startOffset : null;
}

export function BlockChrome({ children, ...props }: BlockChromeProps & { children: ReactNode }) {
  const { id, label, selected, editing, dragging, order, resize, onSelect, onEdit } = props;
  const { listeners, setNodeRef, isDragging } = useDraggable({ id, data: { kind: "block", id } satisfies BlockDragData, disabled: editing });
  // Si ya estaba elegido antes de este toque, el toque es para escribir (el foco lo elige antes del click).
  const wasSelected = useRef(false);
  // La imagen ocupa una parte del ancho: el marco la sigue a ella, no al renglón.
  const frame =
    resize?.kind === "width"
      ? { width: `${resize.value}%`, left: `${resize.align === "left" ? 0 : resize.align === "center" ? (100 - resize.value) / 2 : 100 - resize.value}%` }
      : { width: "100%", left: 0 };
  return (
    <m.div layout="position" layoutDependency={order} transition={springs.standard} data-block-id={id} className={cn("group/block relative", selected && "z-10")}>
      <div
        ref={setNodeRef}
        {...(editing ? {} : listeners)}
        {...(editing
          ? {}
          : {
              role: "button",
              tabIndex: 0,
              "aria-roledescription": "bloque",
              "aria-label": label,
              "aria-pressed": selected,
              onPointerDown: () => {
                wasSelected.current = selected;
              },
              onFocus: onSelect,
              onClick: (e: { clientX: number; clientY: number }) => {
                if (wasSelected.current && onEdit) onEdit(caretAt(e.clientX, e.clientY));
                else onSelect();
              },
              onKeyDown: (e: KeyboardEvent) => {
                if (e.key !== "Enter" || !onEdit) return;
                e.preventDefault();
                onEdit(null);
              },
            })}
        className={cn(
          "relative outline-none transition-opacity duration-hover",
          editing ? "cursor-text" : cn("select-none", selected && onEdit ? "cursor-text" : "cursor-grab"),
          isDragging && "opacity-30",
        )}
      >
        {children}
        {editing ? null : (
          <span
            aria-hidden
            className={cn(
              "absolute -left-7 top-1/2 grid h-7 w-5 -translate-y-1/2 cursor-grab place-items-center rounded-md text-tertiary opacity-0 transition-opacity duration-hover",
              !dragging && "group-hover/block:opacity-100",
              selected && !dragging && "opacity-100",
            )}
          >
            <GripVertical className="size-4" strokeWidth={1.75} />
          </span>
        )}
      </div>
      <span
        aria-hidden
        data-frame={selected ? "selected" : undefined}
        className={cn("designer-frame", dragging && "opacity-0")}
        style={frame}
      />
      {selected && !editing && !dragging && resize ? <Handles {...props} resize={resize} frame={frame} /> : null}
    </m.div>
  );
}

function Handles({ id, label, scale, resize, frame, onResize }: BlockChromeProps & { resize: BlockResize; frame: { width: string; left: string | number } }) {
  const start = useRef<{ x: number; y: number; value: number; available: number; gesture: string } | null>(null);
  const [active, setActive] = useState(false);
  const wide = resize.kind === "width";
  const [min, max] = wide ? [10, 100] : [resize.min, resize.max];

  const handlers = (side: "left" | "right" | "bottom") => ({
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const row = e.currentTarget.closest("[data-block-id]")?.getBoundingClientRect();
      start.current = { x: e.clientX, y: e.clientY, value: resize.value, available: row?.width ?? 0, gesture: `${id}:${e.timeStamp}` };
      setActive(true);
    },
    onPointerMove: (e: PointerEvent) => {
      const from = start.current;
      if (!from) return;
      const next =
        resize.kind === "width"
          ? imageWidthPct({ start: from.value, dx: e.clientX - from.x, available: from.available, align: resize.align, side: side === "left" ? "left" : "right" })
          : blockHeightPt({ start: from.value, dy: e.clientY - from.y, scale, min, max });
      if (next !== resize.value) onResize(next, from.gesture);
    },
    onLostPointerCapture: () => {
      start.current = null;
      setActive(false);
    },
    onKeyDown: (e: KeyboardEvent) => {
      const by = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
      if (!by || e.altKey) return;
      e.preventDefault();
      onResize(Math.min(max, Math.max(min, Math.round(resize.value + by))), `${id}:keys`);
    },
  });
  const sides = !wide ? (["bottom"] as const) : resize.align === "center" ? (["left", "right"] as const) : resize.align === "left" ? (["right"] as const) : (["left"] as const);
  return (
    <span className="pointer-events-none absolute inset-y-0" style={frame}>
      {sides.map((side) => (
        <button
          key={side}
          type="button"
          role="slider"
          aria-label={`${wide ? "Ancho" : "Alto"} de ${label}`}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={resize.value}
          {...handlers(side)}
          className={cn(
            "designer-handle",
            side === "bottom" ? "-bottom-[0.9375rem] left-1/2 h-5 w-10 -translate-x-1/2 cursor-ns-resize" : "top-1/2 h-10 w-5 -translate-y-1/2 cursor-ew-resize",
            side === "right" && "-right-[0.9375rem]",
            side === "left" && "-left-[0.9375rem]",
          )}
        />
      ))}
      <span
        aria-hidden
        className={cn(
          "absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-foreground px-2.5 py-1 text-footnote font-medium tabular-nums text-background transition-opacity duration-hover",
          active ? "opacity-100" : "opacity-0",
        )}
        style={{ fontFamily: "var(--font-sans, inherit)" }}
      >
        {resize.value} {wide ? "%" : "pt"}
      </span>
    </span>
  );
}
