"use client";

import { createContext, useContext } from "react";
import { Skeleton } from "@/components/primitives/skeleton";
import { cn } from "@/lib/utils";
import type { PatientModalPreview } from "@/lib/patient-modal-origin";
import { PatientHeaderIdentity } from "./[id]/patient-header-identity";

/** Lo que la fila tocada ya sabía del paciente; null si el modal no se abrió desde la lista. */
export const PatientModalPreviewContext = createContext<PatientModalPreview | null>(null);

/** Mientras llega la ficha en el modal. Con la vista previa de la fila, el encabezado real (avatar,
 *  nombre y etapa en el mismo lugar que en la ficha: a dónde viajan desde la fila); sin ella, el
 *  contorno del encabezado. Después, el contorno de los datos, las acciones y las pestañas: con la vista
 *  previa recién aparece si la ficha tarda (como en el video, la tarjeta abre limpia y la ficha entra
 *  con la cascada; un contorno gris que enseguida cambia por la ficha se ve como un salto). */
export function PatientModalSkeleton() {
  const preview = useContext(PatientModalPreviewContext);
  const later = preview ? "animate-fade-in [animation-delay:500ms]" : undefined;
  return (
    <div aria-busy="true">
      {/* El mismo renglón que el encabezado real: al llegar la ficha no salta. */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 xl:pr-10">
        <div className="min-w-0 max-xl:pr-10">
          {preview ? (
            <PatientHeaderIdentity
              patientId={preview.patientId}
              initials={preview.initials}
              stage={preview.stage}
              archived={preview.archived ?? false}
              name={preview.name}
              inDialog
            >
              <Skeleton className={cn("mt-1.5 h-4 w-48", later)} />
            </PatientHeaderIdentity>
          ) : (
            <div className="flex items-center gap-4">
              <Skeleton className="size-14 rounded-full sm:size-16" />
              <div className="space-y-2">
                <Skeleton className="h-8 w-56 max-w-full" />
                <Skeleton className="h-4 w-48" />
              </div>
            </div>
          )}
        </div>
        <div className={cn("flex h-11 items-center gap-2", later)}>
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-36 rounded-full" />
        </div>
      </div>
      <div className={later}>
        <div className="mt-4 flex h-14 items-center gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-24 rounded-full" />
          ))}
        </div>
        <Skeleton className="mt-4 h-[21rem] w-full rounded-[1.75rem]" />
      </div>
    </div>
  );
}
