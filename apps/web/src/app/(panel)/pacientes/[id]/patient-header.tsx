import type { PatientStage } from "@nutri-bot/core";
import { PATIENT_SUMMARY_TEXT } from "@nutri-bot/core";
import { cn } from "@/lib/utils";
import { ClinicalAlert } from "./clinical-alert";
import { HeaderNameButton } from "./header-name-button";
import { PatientHeaderActions } from "./patient-header-actions";
import { PatientHeaderIdentity } from "./patient-header-identity";

const T = PATIENT_SUMMARY_TEXT;

/** Encabezado de la ficha (server), en un renglón: quién es, a la izquierda; qué se puede hacer, a la
 *  derecha. El resto de sus datos está en el Resumen. Va antes de las pestañas de PatientTabs (que son lo
 *  único que se pega arriba al scrollear). */
export function PatientHeader({
  patientId,
  name,
  initials,
  stage,
  ageYears,
  phoneLabel,
  contactLabel,
  riskBackground,
  archived,
  actions,
  className,
  inDialog = false,
}: {
  patientId: string;
  name: string | null;
  initials: string;
  /** null: el contacto no es una persona (sin estado). */
  stage: PatientStage | null;
  ageYears: number | null;
  /** Teléfono formateado; null si el contacto no tiene número (@lid). */
  phoneLabel: string | null;
  /** phoneLabel o HIDDEN_NUMBER_TEXT. */
  contactLabel: string;
  riskBackground: string | null;
  archived: boolean;
  actions: Omit<React.ComponentProps<typeof PatientHeaderActions>, "patientId" | "name" | "contactLabel" | "archived">;
  className?: string;
  /** Dentro del modal de la lista: el nombre es el título del diálogo (Radix lo pide). */
  inDialog?: boolean;
}) {
  return (
    <div className={className}>
      {/* En el modal, el primer renglón deja lugar a la X de cerrar (arriba a la derecha). */}
      <div className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-4", inDialog && "xl:pr-10")}>
        <div className={cn("min-w-0", inDialog && "max-xl:pr-10")}>
          <PatientHeaderIdentity
            patientId={patientId}
            initials={initials}
            stage={stage}
            archived={archived}
            name={name}
            inDialog={inDialog}
            nameAside={!name ? <HeaderNameButton patientId={patientId} phoneLabel={phoneLabel} /> : null}
          >
            <p className="mt-0.5 text-callout tabular-nums text-muted-foreground">
              {/* Si no entran juntos, el teléfono baja entero y el punto no queda colgado. */}
              <span className="whitespace-nowrap">{ageYears !== null ? T.ageYears(ageYears) : T.ageNotLoaded}</span>
              <span className="max-sm:hidden"> · </span>
              <span className="whitespace-nowrap max-sm:block">{contactLabel}</span>
            </p>
          </PatientHeaderIdentity>
        </div>
        <PatientHeaderActions
          patientId={patientId}
          name={name?.trim() || null}
          contactLabel={contactLabel}
          archived={archived}
          {...actions}
        />
      </div>

      {riskBackground ? <ClinicalAlert background={riskBackground} compact /> : null}
    </div>
  );
}
