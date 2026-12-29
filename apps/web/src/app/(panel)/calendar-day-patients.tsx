import type { CSSProperties } from "react";
import { patientInitials } from "@nutri-bot/core";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { cn } from "@/lib/utils";
import { AppointmentStatusDot } from "./appointment-status-dot";
import { statusClass, type DayAppointment } from "./calendar-day-panel";

/** Turnos con pastilla (y avatar) en cada casilla del Mes; el resto va en «+N más». */
export const DAY_MAX_EVENTS = 3;

/**
 * Los pacientes de las pastillas del día: sus avatares, encimados, asoman por la esquina de la casilla con el
 * fondo y la marca de su estado. Decorativo: el clic lo toma la casilla y el panel del día los nombra.
 * `items` son todos los turnos visibles del día, en orden.
 */
export function CalendarDayPatients({ items }: { items: readonly DayAppointment[] }) {
  const shown = items.slice(0, DAY_MAX_EVENTS);
  if (shown.length === 0) return null;
  return (
    <span aria-hidden className="day-patients-stack" data-more={items.length > DAY_MAX_EVENTS || undefined}>
      {shown.map((it, i) => (
        // El de la izquierda queda arriba: así ninguno tapa la marca del anterior.
        <span key={it.id} className="day-patient" style={{ "--i": i, zIndex: shown.length - i } as CSSProperties}>
          <span className={cn(statusClass(it.status), "home-enter relative block rounded-[0.8rem] p-[3px]")} style={{ "--i": 6 + i } as CSSProperties}>
            <AccountAvatar seed={it.patientId} initials={patientInitials(it.patientName)} className="size-7" />
            <span className="absolute bottom-0 right-0 flex rounded-full bg-[var(--fc-event-bg-color)] p-px">
              <AppointmentStatusDot status={it.status} color={it.serviceColor} />
            </span>
          </span>
        </span>
      ))}
    </span>
  );
}
