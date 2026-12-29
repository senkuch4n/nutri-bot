"use client";

import type { MouseEvent } from "react";
import { Pencil } from "lucide-react";
import { HIDDEN_NUMBER_TEXT, PATIENT_ARCHIVE_TEXT, PATIENT_DIRECTORY_TEXT, capitalizeFirst, type PatientDirectoryRow, type PatientStage } from "@nutri-bot/core";
import { BlurredPhone } from "@/components/blurred-phone";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { cn } from "@/lib/utils";

const T = PATIENT_DIRECTORY_TEXT;

export type PatientView = "list" | "grid";

/** El mismo dibujo del paciente en Inicio, la lista y la ficha. `morphId`: elemento compartido del
 *  MorphDialog (viaja entre la fila y el encabezado de la ficha). */
export function PatientAvatar({
  patientId,
  initials,
  className,
  morphId,
}: {
  patientId: string;
  initials: string;
  className?: string;
  morphId?: string;
}) {
  return <AccountAvatar seed={patientId} initials={initials} morphId={morphId} className={cn("size-11 shrink-0", className)} />;
}

const stageTones: Record<PatientStage, string> = {
  in_progress: "bg-success-muted text-success",
  dropped: "bg-secondary text-muted-foreground",
};

/** "Archivado" va en lugar de la etapa. */
export function StageBadge({ stage, archived, morphId }: { stage: PatientStage; archived?: boolean; morphId?: string }) {
  return (
    <span
      data-morph-id={morphId}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-footnote font-medium",
        archived ? stageTones.dropped : stageTones[stage],
      )}
    >
      {archived ? PATIENT_ARCHIVE_TEXT.archivedBadge : T.stage[stage]}
    </span>
  );
}

const cardClass = (grid: boolean) =>
  cn(
    "group flex w-full gap-4 rounded-2xl border border-border/70 bg-card text-left shadow-card press-sm",
    "hover:bg-overlay-hover pressed:bg-overlay-pressed",
    "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
    grid ? "h-full flex-col px-5 py-5" : "min-h-16 items-center px-5 py-4 sm:px-6",
  );

const avatarClass = (grid: boolean) =>
  cn(
    "transition-transform duration-300 ease-out-soft group-hover:scale-105 motion-reduce:transition-none",
    grid && "size-14",
  );

/** Sin nombre, el contacto se reconoce por el teléfono. */
function ContactLabel({ row }: { row: PatientDirectoryRow }) {
  return row.phoneLabel ? <BlurredPhone label={row.phoneLabel} /> : HIDDEN_NUMBER_TEXT;
}

/** Tarjeta de un paciente en la lista (fila ancha) o en la cuadrícula. Abre la ficha con un toque;
 *  el botón es el origen del MorphDialog. El `<li>` lo pone la lista, que es la que anima. */
export function PatientCard({
  row,
  view,
  onOpen,
  onIntent,
}: {
  row: PatientDirectoryRow;
  view: PatientView;
  onOpen: (row: PatientDirectoryRow, origin: HTMLElement) => void;
  /** Al apuntar o enfocar: la ficha se precarga y el modal abre sin esperar al servidor. */
  onIntent?: (row: PatientDirectoryRow) => void;
}) {
  const grid = view === "grid";
  return (
    <button
      type="button"
      onClick={(e: MouseEvent<HTMLButtonElement>) => onOpen(row, e.currentTarget)}
      onPointerEnter={onIntent ? () => onIntent(row) : undefined}
      onFocus={onIntent ? () => onIntent(row) : undefined}
      className={cardClass(grid)}
    >
      <span className={cn("flex min-w-0 items-center gap-4", !grid && "flex-1")}>
        <PatientAvatar
          patientId={row.id}
          initials={row.initials || "?"}
          morphId="avatar"
          className={avatarClass(grid)}
        />
        <span className="min-w-0">
          <span data-morph-id="name" className="block truncate text-headline text-foreground">
            {row.name ?? <ContactLabel row={row} />}
          </span>
          <span className="mt-0.5 block truncate text-footnote text-muted-foreground">
            {row.statusLine}
            {row.name && row.phoneLabel ? (
              <>
                {" · "}
                <BlurredPhone label={row.phoneLabel} />
              </>
            ) : null}
          </span>
        </span>
      </span>
      {/* Sin nombre (solo archivados), en la fila no entran la etiqueta y el teléfono: gana el teléfono. */}
      {row.name || grid ? (
        <span className={cn("shrink-0", grid && "mt-auto")}>
          <StageBadge stage={row.stage} archived={row.archived} morphId="stage" />
        </span>
      ) : null}
    </button>
  );
}

/** Contacto que escribió y todavía no tiene nombre: la misma tarjeta (abre la ficha), con «Poner nombre» donde
 *  las demás llevan la etapa. El botón va encima de la tarjeta y no adentro: es otra acción. */
export function UnnamedCard({
  row,
  view,
  onOpen,
  onIntent,
  onSetName,
}: Parameters<typeof PatientCard>[0] & { onSetName: (row: PatientDirectoryRow) => void }) {
  const grid = view === "grid";
  const label = row.phoneLabel ?? HIDDEN_NUMBER_TEXT;
  return (
    <div className="relative h-full">
      <button
        type="button"
        onClick={(e: MouseEvent<HTMLButtonElement>) => onOpen(row, e.currentTarget)}
        onPointerEnter={onIntent ? () => onIntent(row) : undefined}
        onFocus={onIntent ? () => onIntent(row) : undefined}
        className={cn(cardClass(grid), grid ? "pb-[4.5rem]" : "pr-16 sm:pr-48")}
      >
        <span className="flex min-w-0 items-center gap-4">
          {/* "?" también en la ficha, a donde viaja. */}
          <PatientAvatar patientId={row.id} initials="?" morphId="avatar" className={avatarClass(grid)} />
          <span className="min-w-0">
            <span data-morph-id="name" className="block truncate text-headline text-foreground">
              <ContactLabel row={row} />
            </span>
            <span className="mt-0.5 block truncate text-footnote text-muted-foreground">
              {capitalizeFirst(row.lastContactLabel)}
            </span>
          </span>
        </span>
      </button>
      <button
        type="button"
        aria-label={`${T.setName}: ${label}`}
        onClick={() => onSetName(row)}
        className={cn(
          "absolute inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[var(--brand-soft)] text-callout font-medium text-[var(--brand)] press touch-target",
          "hover:bg-[oklch(0.48_calc(0.11*var(--brand-chroma))_var(--brand-hue)/0.18)]",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          grid ? "bottom-5 left-5 px-4" : "inset-y-0 right-5 my-auto w-10 sm:right-6 sm:w-auto sm:px-4",
        )}
      >
        <Pencil className="size-4" strokeWidth={1.75} aria-hidden />
        <span className={cn(!grid && "hidden sm:inline")}>{T.setName}</span>
      </button>
    </div>
  );
}
