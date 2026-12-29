import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { PATIENT_SUMMARY_TEXT, type WeightStop } from "@nutri-bot/core";
import { PatientDataSection, type PatientDataSectionProps } from "./patient-data-section";
import { PatientTabButton } from "./patient-tabs";
import { WeightProgress, type NextAppointment } from "./weight-progress";

const T = PATIENT_SUMMARY_TEXT;

export interface SummarySectionProps {
  patientId: string;
  nextAppointment: NextAppointment | null;
  lastConsultation: { id: string; whenLabel: string; recordedText: string } | null;
  activePlan: { id: string; title: string; sinceLabel: string } | null;
  weights: WeightStop[];
  data: PatientDataSectionProps;
}

/** Un renglón que lleva a su detalle; sin destino, solo informa. */
function Entry({ title, primary, secondary, href, action }: { title: string; primary: string; secondary?: string; href?: string; action?: ReactNode }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block text-footnote text-muted-foreground">{title}</span>
        <span className="mt-0.5 block text-pretty text-title-3">{primary}</span>
        {secondary ? <span className="mt-0.5 block text-callout text-muted-foreground">{secondary}</span> : null}
      </span>
      {href ? <ChevronRight className="size-4 shrink-0 text-tertiary" strokeWidth={2} aria-hidden /> : action}
    </>
  );
  const row = "-mx-3 flex items-center gap-3 rounded-2xl px-3 py-3";
  return href ? (
    <Link
      href={href}
      className={`${row} press-sm transition-colors duration-hover hover:bg-black/[0.035] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}
    >
      {body}
    </Link>
  ) : (
    <div className={row}>{body}</div>
  );
}

/** Pestaña Resumen: cómo viene (peso, notas y próximo turno), en qué está (última consulta y plan) y sus datos. Server
 *  component; lo interactivo es cliente. */
export function SummarySection({ patientId, nextAppointment, lastConsultation, activePlan, weights, data }: SummarySectionProps) {
  return (
    <div className="space-y-6">
      <WeightProgress
        patientId={patientId}
        stops={weights}
        hasConsultations={lastConsultation !== null}
        nextAppointment={nextAppointment}
      />
      <PatientDataSection {...data}>
        {lastConsultation ? (
          <Entry
            title={T.lastConsultation}
            primary={lastConsultation.whenLabel}
            secondary={lastConsultation.recordedText}
            href={`/pacientes/${patientId}/consultas/${lastConsultation.id}`}
          />
        ) : (
          <Entry title={T.lastConsultation} primary={T.noConsultations} />
        )}
        {activePlan ? (
          <Entry title="Plan" primary={activePlan.title} secondary={activePlan.sinceLabel} href={`/pacientes/${patientId}/planes/${activePlan.id}`} />
        ) : (
          <Entry title="Plan" primary={T.noActivePlan} action={<PatientTabButton tab="planes">{T.seePlans}</PatientTabButton>} />
        )}
      </PatientDataSection>
    </div>
  );
}
