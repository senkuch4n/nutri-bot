"use client";

import Link from "next/link";
import { Plus, Stethoscope } from "lucide-react";
import { Button, EmptyState } from "@/components/ui";
import { usePendingDeletions } from "@/lib/deferred-delete";
import { NewConsultationButton } from "./consultation-date-sheet";

export interface ConsultationRow {
  id: string;
  /** "Miércoles 24/09" (formatConsultationDay, en la zona de la profesional). */
  dayLabel: string;
  /** "Con turno (Control) · 10:00" o "Sin turno". */
  originLabel: string;
  /** "Se registró: peso, calorías y notas" o "Sin registros". */
  recordedText: string;
  /** "24" y "dic": la fecha, grande, a la izquierda. */
  day: string;
  month: string;
  notes: string | null;
}

/** Pestaña Consultas (HU-017c-2): "Nueva consulta" arriba y de la más nueva a la más vieja, cada una
 *  con su fecha y lo que se anotó. */
export function ConsultationsSection({
  patientId,
  todayKey,
  consultations,
}: {
  patientId: string;
  todayKey: string;
  consultations: ConsultationRow[];
}) {
  // HU-017c-3: la consulta con borrado pendiente ("Deshacer") no se lista.
  const pending = usePendingDeletions();
  const visible = consultations.filter((c) => !pending.has(`consultation:${c.id}`));
  const newButton = (
    <NewConsultationButton
      patientId={patientId}
      todayKey={todayKey}
      trigger={
        <Button type="button" variant="tinted" className="rounded-full">
          <Plus aria-hidden />
          Nueva consulta
        </Button>
      }
    />
  );

  return (
    <section aria-labelledby="consultas-titulo">
      <div className="mb-2 flex min-h-11 px-1 flex-wrap items-center justify-between gap-3">
        <h2 id="consultas-titulo" className="text-title-3">
          Consultas
        </h2>
        {visible.length > 0 ? newButton : null}
      </div>
      {visible.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          title="Todavía no hay consultas"
          description="Se crean solas al marcar un turno como completado, o podés crear una a mano."
          action={newButton}
        />
      ) : (
        <ul>
          {visible.map((c) => (
            <li key={c.id}>
              <Link
                href={`/pacientes/${patientId}/consultas/${c.id}`}
                className="-mx-2 grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 rounded-3xl px-3 py-4 press-sm transition-colors duration-hover hover:bg-black/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:py-5"
              >
                {/* La fecha entera está en el texto. */}
                <span aria-hidden>
                  <span className="block text-title-1 font-semibold tabular-nums">{c.day}</span>
                  <span className="block text-footnote text-muted-foreground">{c.month}</span>
                </span>
                <span className="min-w-0">
                  <span className="line-clamp-3 whitespace-pre-line text-pretty text-title-3 font-normal">{c.notes ?? c.recordedText}</span>
                  <span className="mt-1.5 block text-callout text-muted-foreground">
                    {c.dayLabel} · <span className="tabular-nums">{c.originLabel}</span>
                  </span>
                  {c.notes ? <span className="block text-callout text-muted-foreground">{c.recordedText}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
