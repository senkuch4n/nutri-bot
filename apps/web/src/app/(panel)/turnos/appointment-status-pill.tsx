import type { AppointmentListRow, AppointmentRowStatus } from "@nutri-bot/core";
import { cn } from "@/lib/utils";

// Etiqueta plana, como la etapa en Pacientes. Verde = lo que viene y rosa = no vino, como en el calendario; lo ya
// cerrado queda en gris. El texto distingue el estado; el color solo se suma.
const NEUTRAL = "bg-secondary text-foreground/75";
const CANCELLED = "bg-secondary/60 text-muted-foreground";

const STATUS_CLASS: Record<AppointmentRowStatus, string> = {
  upcoming: "bg-[var(--brand-soft)] text-[var(--brand)]",
  unclosed: NEUTRAL,
  completed: NEUTRAL,
  no_show: "bg-[#fbe4e1] text-[#8a322b]",
  awaiting_deposit: NEUTRAL,
  cancelled: CANCELLED,
  deposit_unpaid: CANCELLED,
};

/** Estado de un turno, en Turnos y en el Inicio. */
export function StatusPill({ row }: { row: AppointmentListRow }) {
  return (
    <span className="inline-flex flex-col items-start gap-1 lg:items-end">
      <span
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-footnote font-medium more-contrast:outline more-contrast:outline-1 more-contrast:outline-input",
          STATUS_CLASS[row.rowStatus],
        )}
      >
        {/* El mismo punto de la tarjeta «Sin cerrar»: espera una acción. */}
        {row.rowStatus === "unclosed" ? <span aria-hidden className="size-1.5 rounded-full bg-[var(--brand)]" /> : null}
        {row.statusLabel}
      </span>
      {row.statusNote ? <span className="text-footnote text-muted-foreground">{row.statusNote}</span> : null}
    </span>
  );
}
