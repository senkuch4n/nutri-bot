"use client";

// HU-032a-2 (SDD 8.3): barra de arriba del editor. Volver · nombre editable (1..80) · estado (Guardado / Cambios sin
// guardar / Guardando…) · Deshacer · Rehacer · Vista previa · Guardar. El zoom va sobre la hoja (ZoomPill).
import type { ReactNode } from "react";
import { ChevronLeft, Eye, Minus, Plus, Redo2, Undo2 } from "lucide-react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/primitives/tooltip";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2;
const ZOOM_STEP = 0.1;

function IconButton({ label, shortcut, onClick, disabled, children }: { label: string; shortcut?: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label={label} onClick={onClick} disabled={disabled} aria-keyshortcuts={shortcut}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export type SaveStatus = "saved" | "dirty" | "saving";

export function DesignerTopbar({
  name,
  nameError,
  onRename,
  status,
  onBack,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onPreview,
  onSave,
}: {
  name: string;
  nameError: string | null;
  onRename: (name: string) => void;
  status: SaveStatus;
  onBack: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onPreview: () => void;
  onSave: () => void;
}) {
  const statusText = status === "saving" ? DESIGN_TEXT.statusSaving : status === "dirty" ? DESIGN_TEXT.statusDirty : DESIGN_TEXT.statusSaved;
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 px-4">
      <Button type="button" variant="plain" size="sm" onClick={onBack} className="-ml-1 gap-0.5 px-2">
        <ChevronLeft className="size-4" strokeWidth={2} aria-hidden />
        Diseños
      </Button>
      <div className="relative min-w-0 max-w-sm" style={{ width: `${Math.max(10, name.length + 3)}ch` }}>
        <label htmlFor="designer-name" className="sr-only">
          Nombre del diseño
        </label>
        <input
          id="designer-name"
          name="name"
          autoComplete="off"
          value={name}
          maxLength={120}
          onChange={(e) => onRename(e.target.value)}
          aria-invalid={nameError ? true : undefined}
          aria-describedby={nameError ? "designer-name-error" : undefined}
          className={cn(
            "h-9 w-full truncate rounded-md border border-transparent bg-transparent px-2 text-headline transition-colors duration-hover hover:border-input focus-visible:border-ring focus-visible:shadow-focus focus-visible:outline-none",
            nameError && "border-destructive",
          )}
        />
        {nameError ? (
          <p id="designer-name-error" role="alert" className="absolute left-2 top-full mt-0.5 whitespace-nowrap rounded bg-background px-1 text-footnote text-destructive shadow-card">
            {nameError}
          </p>
        ) : null}
      </div>
      <p role="status" aria-live="polite" className={cn("shrink-0 text-footnote", status === "dirty" ? "text-foreground" : "text-muted-foreground")}>
        {status === "dirty" ? <span aria-hidden className="mr-1.5 inline-block size-1.5 rounded-full align-middle" style={{ background: "var(--brand)" }} /> : null}
        {statusText}
      </p>

      <div className="ml-auto flex items-center gap-1">
        <IconButton label="Deshacer" shortcut="Meta+Z Control+Z" onClick={onUndo} disabled={!canUndo}>
          <Undo2 aria-hidden />
        </IconButton>
        <IconButton label="Rehacer" shortcut="Meta+Shift+Z Control+Y" onClick={onRedo} disabled={!canRedo}>
          <Redo2 aria-hidden />
        </IconButton>
        <span aria-hidden className="mx-1 h-5 w-px bg-border" />
        <Button type="button" variant="secondary" onClick={onPreview}>
          <Eye aria-hidden />
          Vista previa
        </Button>
        <Button type="button" onClick={onSave} loading={status === "saving"} disabled={status === "saved"} aria-keyshortcuts="Meta+S Control+S">
          Guardar
        </Button>
      </div>
    </header>
  );
}

/** Zoom, flotando sobre la hoja: el porcentaje vuelve a ajustar al ancho. */
export function ZoomPill({ zoom, onZoom, onFit }: { zoom: number; onZoom: (zoom: number) => void; onFit: () => void }) {
  const clamp = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 10) / 10));
  return (
    <div role="group" aria-label="Zoom" className="material-float flex items-center rounded-full p-0.5">
      <IconButton label="Alejar" onClick={() => onZoom(clamp(zoom - ZOOM_STEP))} disabled={zoom <= ZOOM_MIN}>
        <Minus aria-hidden />
      </IconButton>
      <Tooltip>
        <TooltipTrigger asChild>
          <button type="button" onClick={onFit} aria-label={`Zoom ${Math.round(zoom * 100)} %. Ajustar al ancho`} className="h-9 min-w-14 rounded-full text-callout tabular-nums press-none hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
            {Math.round(zoom * 100)} %
          </button>
        </TooltipTrigger>
        <TooltipContent>Ajustar al ancho</TooltipContent>
      </Tooltip>
      <IconButton label="Acercar" onClick={() => onZoom(clamp(zoom + ZOOM_STEP))} disabled={zoom >= ZOOM_MAX}>
        <Plus aria-hidden />
      </IconButton>
    </div>
  );
}
