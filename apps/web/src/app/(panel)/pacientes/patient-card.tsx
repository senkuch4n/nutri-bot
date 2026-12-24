"use client";

import type { MouseEvent } from "react";
import { PATIENT_DIRECTORY_TEXT, type PatientDirectoryRow, type PatientStage } from "@nutri-bot/core";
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

export function StageBadge({ stage, morphId }: { stage: PatientStage; morphId?: string }) {
  return (
    <span
      data-morph-id={morphId}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md px-2 py-0.5 text-footnote font-medium",
        stageTones[stage],
      )}
    >
      {T.stage[stage]}
    </span>
  );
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
      className={cn(
        "group flex w-full gap-4 rounded-2xl border border-border/70 bg-card text-left shadow-card press-sm",
        "hover:bg-overlay-hover pressed:bg-overlay-pressed",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        grid ? "h-full flex-col px-5 py-5" : "min-h-16 items-center px-5 py-4 sm:px-6",
      )}
    >
      <span className={cn("flex min-w-0 items-center gap-4", !grid && "flex-1")}>
        <PatientAvatar
          patientId={row.id}
          initials={row.initials}
          morphId="avatar"
          className={cn(
            "transition-transform duration-300 ease-out-soft group-hover:scale-105 motion-reduce:transition-none",
            grid && "size-14",
          )}
        />
        <span className="min-w-0">
          <span data-morph-id="name" className="block truncate text-headline text-foreground">
            {row.name}
          </span>
          <span className="mt-0.5 block truncate text-footnote text-muted-foreground">
            {row.statusLine}
            {row.phoneLabel ? (
              <>
                {" · "}
                <BlurredPhone label={row.phoneLabel} />
              </>
            ) : null}
          </span>
        </span>
      </span>
      <span className={cn("shrink-0", grid && "mt-auto")}>
        <StageBadge stage={row.stage} morphId="stage" />
      </span>
    </button>
  );
}
