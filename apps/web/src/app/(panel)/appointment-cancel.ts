"use client";

import { useCallback } from "react";
import { AGENDA_TEXT, firstName } from "@nutri-bot/core";
import { useDeferredDelete } from "@/lib/deferred-delete";
import { notify } from "@/lib/notify";
import { cancelAppointmentAction } from "./actions";
import type { SelectedAppointment } from "./appointment-detail-sheet";

// HU-021 (T15). Cancelación de un turno con "Deshacer", compartida por el calendario y /turnos. La key
// es la misma en las dos pantallas: una cancelación pendiente se ve igual en las dos.

/** Key del "Deshacer" de la cancelación de un turno (la misma que usaba calendar-client). */
export function appointmentCancelKey(appointmentId: string): string {
  return `appointment-cancel:${appointmentId}`;
}

/** El pedido que sale al vencer el "Deshacer". Si ya estaba cancelado, lo dice y lo da por resuelto: el
 *  turno sigue oculto y la pantalla se refresca, sin el toast de error. */
export async function commitAppointmentCancel(appointmentId: string, expectedStatus?: "AWAITING_PAYMENT") {
  const result = await cancelAppointmentAction(appointmentId, undefined, expectedStatus);
  if (!result.alreadyCancelled) return result;
  notify.info(result.error!);
  return { ok: true };
}

/** Agenda la cancelación con "Deshacer" de 8 s: deferredDelete con AGENDA_TEXT.cancel.*,
 *  commit = commitAppointmentCancel(appt.id), guardUnload: true. `onCommitted` refresca la pantalla,
 *  se haya cancelado o no. */
export function useScheduleAppointmentCancel(options?: {
  onCommitted?: () => void;
}): (appt: Pick<SelectedAppointment, "id" | "patientName">) => void {
  const deferredDelete = useDeferredDelete();
  const onCommitted = options?.onCommitted;
  return useCallback(
    (appt) => {
      deferredDelete({
        key: appointmentCancelKey(appt.id),
        message: AGENDA_TEXT.cancel.scheduled(firstName(appt.patientName)),
        undoneMessage: AGENDA_TEXT.cancel.undone,
        commit: async () => {
          const result = await commitAppointmentCancel(appt.id);
          // Si no se canceló, el turno cambió: se refresca igual (con ok, lo hace el borrado diferido).
          if (!result.ok) onCommitted?.();
          return result;
        },
        guardUnload: true,
        errorMessage: AGENDA_TEXT.cancel.error,
        onCommitted,
      });
    },
    [deferredDelete, onCommitted],
  );
}
