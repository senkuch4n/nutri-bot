"use client";

import { usePendingDeletions } from "@/lib/deferred-delete";
import { EvolutionCharts } from "./evolution-charts";
import { EvolutionForm } from "./evolution-form";
import { EvolutionTable } from "./evolution-table";
import type { EvolutionRow } from "./evolution-types";

export type { EvolutionRow } from "./evolution-types";

/** Pestaña Evolución: alta de medición, gráficos y tabla de mediciones. */
export function EvolutionSection({
  patientId,
  entries,
  todayKey,
}: {
  patientId: string;
  entries: EvolutionRow[];
  /** "yyyy-MM-dd" de hoy en la zona de la profesional (calculado en el server). */
  todayKey: string;
}) {
  // HU-017c-3: lo que tiene un borrado pendiente ("Deshacer") no se grafica ni se lista.
  const pending = usePendingDeletions();
  const visible = entries.filter((e) => !pending.has(`measurement:${e.id}`) && !pending.has(`isak:${e.id}`));
  return (
    <div className="space-y-8">
      <section aria-labelledby="nueva-medicion-titulo">
        <h2 id="nueva-medicion-titulo" className="text-title-3">
          Nueva medición
        </h2>
        <p className="mb-4 mt-0.5 text-callout text-muted-foreground">Fecha, peso y nota. El resto de las medidas es opcional.</p>
        <EvolutionForm patientId={patientId} todayKey={todayKey} />
      </section>
      <EvolutionCharts entries={visible} />
      <EvolutionTable patientId={patientId} entries={visible} />
    </div>
  );
}
