"use client";

import { useState } from "react";
import { MorphDialog, MorphDialogContent } from "@/components/primitives/morph-dialog";
import { cn } from "@/lib/utils";
import { AppointmentDetailBody, type SelectedAppointment } from "../appointment-detail-sheet";

/**
 * HU-021 (SDD 7.6, T14). Detalle del turno (Inicio, calendario y /turnos): el mismo cuerpo del calendario dentro
 * de un MorphDialog que crece en el lugar de lo que se tocó y le devuelve el foco al
 * cerrar. Turnos CANCELLED / AWAITING_PAYMENT → modo lectura (lo decide AppointmentDetailBody).
 */
export function AppointmentDetailDialog({
  appt,
  origin,
  tz,
  currency,
  onClose,
  onChanged,
  onUpdated,
  onCancel,
  centered = false,
}: {
  appt: SelectedAppointment | null;
  origin: HTMLElement | null;
  tz: string;
  currency: string;
  onClose: () => void;
  onChanged: () => void;
  onUpdated: (next: SelectedAppointment) => void;
  onCancel: (appt: SelectedAppointment) => void;
  /** Crece desde lo que se tocó hasta el centro: en /turnos la fila ocupa todo el ancho y no sirve de ancla. */
  centered?: boolean;
}) {
  // El último turno mostrado se conserva mientras dura la animación de salida (appt ya es null).
  const [shown, setShown] = useState(appt);
  if (appt && appt !== shown) setShown(appt);

  return (
    <MorphDialog
      open={appt !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      origin={origin}
    >
      <MorphDialogContent
        // Fondo claro y ✕ a la izquierda; la barra de íconos del cuerpo le deja lugar (pl-14).
        className={cn(
          "ink-accent w-[min(100%,32rem)] bg-[#f9f8fa] [&_[data-appointment-header]]:pl-14",
          "[&_[data-morph-scroll-body]]:max-h-[min(85dvh,var(--morph-anchor-available-height,85dvh))]",
          "[&_[data-morph-scroll-body]]:[scrollbar-width:thin] [&_[data-morph-scroll-body]]:[scrollbar-color:rgb(0_0_0/0.2)_transparent]",
        )}
        closeSide="left"
        // Por defecto se transforma en el lugar de lo que se tocó, sin viajar al centro.
        anchor={centered ? "center" : "origin"}
        onOpenAutoFocus={(e) => {
          // Igual que el Sheet del calendario: el foco inicial va al nombre, no a "Editar motivo".
          const title = (e.target as HTMLElement | null)?.querySelector<HTMLElement>("[data-appointment-title]");
          if (title) {
            e.preventDefault();
            title.focus();
          }
        }}
      >
        {shown ? (
          <AppointmentDetailBody
            key={shown.id}
            appt={shown}
            tz={tz}
            currency={currency}
            onClose={onClose}
            onChanged={onChanged}
            onUpdated={onUpdated}
            onCancel={onCancel}
          />
        ) : null}
      </MorphDialogContent>
    </MorphDialog>
  );
}
