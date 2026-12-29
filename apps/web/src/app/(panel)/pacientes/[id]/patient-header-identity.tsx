import type { ReactNode } from "react";
import type { PatientStage } from "@nutri-bot/core";
import { PATIENT_SUMMARY_TEXT } from "@nutri-bot/core";
import { MorphDialogTitle } from "@/components/primitives/morph-dialog";
import { cn } from "@/lib/utils";
import { PatientAvatar, StageBadge } from "../patient-card";

const T = PATIENT_SUMMARY_TEXT;

const titleClass = (name: string | null) =>
  cn("min-w-0 truncate text-title-2 font-semibold sm:text-title-1", name ? "text-foreground" : "text-muted-foreground");

/** Avatar, nombre y etapa del encabezado de la ficha. Lo usan el encabezado y el que se muestra mientras
 *  carga el modal (con lo que ya sabía la fila): los dos quedan en el mismo lugar. El avatar, el
 *  nombre y la etapa son elementos compartidos del MorphDialog (`morphId`/`data-morph-id`). */
export function PatientHeaderIdentity({
  patientId,
  initials,
  stage,
  archived,
  name,
  inDialog,
  nameAside,
  children,
}: {
  patientId: string;
  initials: string;
  stage: PatientStage | null;
  archived: boolean;
  name: string | null;
  /** Dentro del modal de la lista: el nombre es el título del diálogo (Radix lo pide). */
  inDialog: boolean;
  /** Al lado del nombre (p. ej. el botón para cargarlo). */
  nameAside?: ReactNode;
  /** El renglón de abajo del nombre. */
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <PatientAvatar patientId={patientId} initials={initials || "?"} morphId="avatar" className="size-14 sm:size-16" />
      <div className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {inDialog ? (
            <MorphDialogTitle asChild className={titleClass(name)}>
              <h1 data-morph-id="name">{name ?? T.unnamed}</h1>
            </MorphDialogTitle>
          ) : (
            <h1 data-morph-id="name" className={titleClass(name)}>
              {name ?? T.unnamed}
            </h1>
          )}
          {archived || stage ? <StageBadge stage={stage ?? "dropped"} archived={archived} morphId="stage" /> : null}
          {nameAside}
        </div>
        {children}
      </div>
    </div>
  );
}
