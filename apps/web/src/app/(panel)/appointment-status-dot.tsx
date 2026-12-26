import { Check, X, type LucideIcon } from "lucide-react";
import type { CSSProperties } from "react";

/** Estados que muestra el calendario, en el orden de los filtros. */
export const CALENDAR_STATUSES = ["CONFIRMED", "COMPLETED", "NO_SHOW"] as const;
export type CalendarStatus = (typeof CALENDAR_STATUSES)[number];

// Confirmado es un punto; los demás, su propio dibujo.
const STATUS_GLYPH: Record<CalendarStatus, LucideIcon | null> = {
  CONFIRMED: null,
  COMPLETED: Check,
  NO_SHOW: X,
};

/**
 * Marca del turno: la forma es el estado (punto = confirmado, tilde = vino, cruz = no vino) y el color, el del
 * servicio, llevado a la paleta de Numa en .appt-dot (globals.css). Sin relleno ni anillo: el fondo de la
 * pastilla ya habla del estado. La usan el calendario, el panel del día y el popover de Filtros.
 */
export function AppointmentStatusDot({ status, color }: { status: string; color: string }) {
  const Glyph = STATUS_GLYPH[status as CalendarStatus] ?? null;
  return (
    <span aria-hidden className="appt-dot" style={{ "--service": color } as CSSProperties}>
      {Glyph ? <Glyph className="size-3" strokeWidth={3} /> : <span className="size-2 rounded-full bg-current" />}
    </span>
  );
}
