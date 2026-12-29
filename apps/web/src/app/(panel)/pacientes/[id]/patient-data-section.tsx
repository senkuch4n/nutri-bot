import type { ReactNode } from "react";
import {
  ACTIVITY_PLAIN_LABELS,
  PATIENT_SUMMARY_TEXT,
  PEDIATRIC_TEXT,
  activityLevelOption,
  ageGroupOf,
  bodyFrameLabel,
  formatDecimalEs,
  formatMacroAmount,
  getMissingFormulaData,
  missingForCaloriesText,
  nutritionGoalLabel,
  sexLabel,
  type ActivityLevel,
  type BodyFrame,
  type NutritionGoal,
  type Sex,
} from "@nutri-bot/core";
import { Alert, Quantity } from "@/components/ui";
import { cn } from "@/lib/utils";
import { ClinicalAlert } from "./clinical-alert";
import { DetailDisclosure } from "./detail-disclosure";
import { EditPatientButton } from "./edit-patient-sheet";
import { PATIENT_DATA_ID, PATIENT_DATA_TITLE_ID, PatientTabLink } from "./patient-tabs";

const T = PATIENT_SUMMARY_TEXT;

export type DatedMeasurement = { value: number; dateLabel: string } | null;

export interface PatientDataSectionProps {
  ageYears: number | null;
  /** "15/06/2004", o null si no está cargada. */
  birthDateLabel: string | null;
  values: { sex: Sex | null; activityLevel: ActivityLevel | null; nutritionGoal: NutritionGoal | null; bodyFrame: BodyFrame | null };
  background: string | null;
  goals: string | null;
  riskFlag: boolean;
  weight: DatedMeasurement;
  height: DatedMeasurement;
  bodyFat: DatedMeasurement;
  /** Última prescripción (Calorías indicadas). */
  prescription: { kcal: number; proteinG: number; fatG: number; carbG: number; dateLabel: string } | null;
}

/** Un dato en un renglón: qué es, y a la derecha el valor o el botón para cargarlo. */
function DataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-2">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right tabular-nums">{children}</dd>
    </div>
  );
}

/** Texto libre: la etiqueta arriba y el texto entero debajo. */
function TextRow({ label, text }: { label: string; text: string | null }) {
  return (
    <div className="py-3">
      <h3 className="text-footnote text-muted-foreground">{label}</h3>
      {text ? <p className="mt-0.5 whitespace-pre-wrap break-words text-body">{text}</p> : <Fill />}
    </div>
  );
}

const Fill = () => (
  <EditPatientButton variant="plain" size="sm" className="-mx-3 -my-1.5 text-[color:var(--brand)] hover:text-[color:var(--brand)]">
    {T.complete}
  </EditPatientButton>
);

const LoadMeasure = () => (
  <PatientTabLink tab="historial" view="medidas" className="text-[color:var(--brand)] hover:text-[color:var(--brand)]">
    {T.load}
  </PatientTabLink>
);

const FORMULA_USES = [
  "Sexo, edad, peso y talla: el gasto en reposo (TMB) con Mifflin-St Jeor y Harris-Benedict; en menores de 18 años, Schofield.",
  "Grasa corporal: Katch-McArdle y Cunningham.",
  "Actividad física: multiplica la TMB para el gasto total del día.",
  "Objetivo: el ajuste de calorías (déficit, mantenimiento o superávit).",
  "Contextura: el peso ideal (Hamwi).",
] as const;

/** "Datos de la paciente" (HU-017c-2). A la izquierda, en qué está (`children`) y lo escrito sobre ella; a la derecha, los datos
 *  sueltos, cada uno con su botón si falta. Lenguaje común; lo técnico, en "Ver detalle". */
export function PatientDataSection({
  ageYears,
  birthDateLabel,
  children,
  values,
  background,
  goals,
  riskFlag,
  weight,
  height,
  bodyFat,
  prescription,
}: PatientDataSectionProps & { children: ReactNode }) {
  const group = ageGroupOf(ageYears);
  const missing = getMissingFormulaData({
    ...values,
    hasBirthDate: ageYears !== null,
    weightKg: weight?.value ?? null,
    heightCm: height?.value ?? null,
  });
  const missingText = missingForCaloriesText(missing);
  const activity = activityLevelOption(values.activityLevel);
  const measured = (m: DatedMeasurement, unit: string, empty: string) =>
    m ? (
      <>
        <Quantity value={m.value} unit={unit} /> <span className="text-muted-foreground">({m.dateLabel})</span>
      </>
    ) : (
      <span className="text-muted-foreground">{empty}</span>
    );

  return (
    <div className="grid gap-x-14 gap-y-6 px-1 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <div>
        {children}
        {riskFlag && background ? (
          <div className="py-3">
            <ClinicalAlert background={background} />
          </div>
        ) : (
          <TextRow label={T.backgroundLabel} text={background} />
        )}
        <TextRow label="Objetivos clínicos" text={goals} />
      </div>

      <section id={PATIENT_DATA_ID} aria-labelledby={PATIENT_DATA_TITLE_ID} className="scroll-mt-[var(--patient-chrome-h)]">
        <h2
          id={PATIENT_DATA_TITLE_ID}
          tabIndex={-1}
          className="mb-1 rounded-sm pt-3 text-title-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {T.dataTitle}
        </h2>
        {group === "PEDIATRIC" ? <Alert tone="info">{PEDIATRIC_TEXT.formulaDataInfo}</Alert> : null}
        {group === "UNDER_5" ? <Alert tone="warning">{PEDIATRIC_TEXT.under5}</Alert> : null}

        <dl className="text-body">
          <DataRow label="Sexo">{sexLabel(values.sex) ?? <Fill />}</DataRow>
          <DataRow label="Nacimiento">{birthDateLabel ?? <Fill />}</DataRow>
          <DataRow label="Peso">{weight ? measured(weight, "kg", "") : <LoadMeasure />}</DataRow>
          <DataRow label="Talla">{height ? measured(height, "cm", "") : <LoadMeasure />}</DataRow>
          <DataRow label="Objetivo">{nutritionGoalLabel(values.nutritionGoal) ?? <Fill />}</DataRow>
          <DataRow label="Actividad física">{values.activityLevel ? ACTIVITY_PLAIN_LABELS[values.activityLevel] : <Fill />}</DataRow>
          <DataRow label="Contextura">{bodyFrameLabel(values.bodyFrame) ?? <Fill />}</DataRow>
          <DataRow label={T.caloriesLabel}>
            {prescription ? (
              T.caloriesPerDay(formatMacroAmount(prescription.kcal, "kcal"), prescription.dateLabel)
            ) : (
              <span className="text-muted-foreground">Sin indicar</span>
            )}
          </DataRow>
        </dl>
        {missingText ? (
          <p className="mt-1 text-pretty text-callout text-muted-foreground">{missingText}</p>
        ) : prescription ? null : (
          <p className="mt-1 text-pretty text-callout text-muted-foreground">{T.caloriesEmpty}</p>
        )}

        <DetailDisclosure label={T.seeDetail}>
          <div className="mt-1 space-y-4 rounded-xl bg-secondary/60 px-4 py-4 text-callout">
            <p className="text-muted-foreground">{T.dataDescription}</p>
            <ul className="space-y-1.5">
              {activity ? <li>{T.activityFactor(formatDecimalEs(activity.factor))}</li> : null}
              {values.bodyFrame === null ? <li>{T.bodyFrameDefault}</li> : null}
              <li>Grasa corporal: {measured(bodyFat, "%", T.notMeasured)}</li>
            </ul>
            {prescription ? (
              <div>
                <p className="font-medium">
                  {T.caloriesLabel} ({prescription.dateLabel})
                </p>
                <ul className="mt-1 space-y-1 tabular-nums">
                  <li>Proteínas: {formatMacroAmount(prescription.proteinG, "g")}</li>
                  <li>Grasas: {formatMacroAmount(prescription.fatG, "g")}</li>
                  <li>Carbohidratos: {formatMacroAmount(prescription.carbG, "g")}</li>
                </ul>
              </div>
            ) : null}
            <div>
              <p className="font-medium">Qué fórmulas usan cada dato</p>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-muted-foreground">
                {FORMULA_USES.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </DetailDisclosure>
      </section>
    </div>
  );
}
