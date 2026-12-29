import {
  BMI_HEALTHY_RANGE_TEXT,
  DIAGNOSIS_TEXT,
  PEDIATRIC_TEXT,
  formatDecimalEs,
  growthZText,
  missingIndicatorsText,
  type AnthropometricDiagnosis,
  type DiagnosisRow,
  type GrowthRow,
} from "@nutri-bot/core";
import { Alert, Quantity, cn } from "@/components/ui";
import { ConsultationBlock } from "./consultation-block";
import {
  BMI_FOR_AGE_TONES,
  BMI_TONES,
  HEALTHY_TONES,
  HEIGHT_FOR_AGE_TONES,
  WAIST_HIP_TONES,
  WAIST_TONES,
  fixedDecimals,
  type Tone,
} from "./diagnosis-rows";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const TITLE = "Diagnóstico antropométrico";

export type DiagnosisSourceKey = "weightKg" | "heightCm" | "waistCm" | "hipCm";

/**
 * "Diagnóstico antropométrico" (HU-004, épica 19). Server component, solo lectura: se calcula en
 * cada render con las mediciones D4 y no se guarda.
 */
export function AnthropometricDiagnosisBlock({
  diagnosis,
  consultationDateLabel,
  otherDates,
  measuredBodyFat,
}: {
  diagnosis: AnthropometricDiagnosis;
  consultationDateLabel: string;
  /** Fecha "dd/MM/yyyy" de cada dato que viene de otra consulta (ausente si es de esta). */
  otherDates: Partial<Record<DiagnosisSourceKey, string>>;
  /** % de grasa medido (D4), para mostrarlo al lado del estimado. */
  measuredBodyFat: { percent: number; dateLabel: string } | null;
}) {
  const anyFromOther = Object.keys(otherDates).length > 0;
  const description = anyFromOther
    ? "Algunos datos son de mediciones anteriores: se indica la fecha."
    : `Con la medición del ${consultationDateLabel}`;

  const datesOf = (...keys: DiagnosisSourceKey[]): string | null => {
    const dates = [...new Set(keys.map((k) => otherDates[k]).filter((d): d is string => Boolean(d)))];
    return dates.length > 0 ? `Del ${dates.join(" y el ")}` : null;
  };

  if (diagnosis.noMeasurements) {
    return <ConsultationBlock title={TITLE} description={DIAGNOSIS_TEXT.noMeasurements} />;
  }

  // HU-008: 5 a 17 años, referencia OMS 2007 (IMC para la edad y talla para la edad).
  if (diagnosis.ageGroup === "PEDIATRIC" && diagnosis.pediatric) {
    const { pediatric } = diagnosis;
    return (
      <ConsultationBlock title={TITLE} description={description}>
        <Alert tone="info" className="mb-5 rounded-2xl">
          {PEDIATRIC_TEXT.diagnosisInfo}
        </Alert>
        <Indicators
          rows={[
            { label: PEDIATRIC_TEXT.bmiForAgeLabel, row: pediatric.bmiForAge, tones: BMI_FOR_AGE_TONES, decimals: 1, reference: PEDIATRIC_TEXT.bmiForAgeReference, source: datesOf("weightKg", "heightCm") },
            { label: PEDIATRIC_TEXT.heightForAgeLabel, row: pediatric.heightForAge, tones: HEIGHT_FOR_AGE_TONES, unit: "cm", decimals: 1, reference: PEDIATRIC_TEXT.heightForAgeReference, source: datesOf("heightCm") },
          ]}
        />
        <p className="mt-4 text-footnote text-muted-foreground">{pediatric.footer}</p>
      </ConsultationBlock>
    );
  }

  const bmi: Indicator = { label: "IMC", row: diagnosis.bmi, tones: BMI_TONES, decimals: 1, reference: diagnosis.minor ? null : `Saludable: ${BMI_HEALTHY_RANGE_TEXT}`, source: datesOf("weightKg", "heightCm") };

  // HU-008: menores de 5, sin referencias (D18): el IMC sin clasificar, como antes.
  if (diagnosis.minor) {
    return (
      <ConsultationBlock title={TITLE} description={description}>
        <Alert tone="warning" className="mb-5 rounded-2xl">
          {PEDIATRIC_TEXT.under5}
        </Alert>
        <Indicators rows={[bmi]} />
      </ConsultationBlock>
    );
  }

  const { waist, waistHipRatio, waistToHeight, conicity, estimatedBodyFat: bodyFat, idealWeights } = diagnosis;
  const measuredText = measuredBodyFat
    ? `Medido: ${formatDecimalEs(measuredBodyFat.percent, 1)} % (bioimpedancia ${measuredBodyFat.dateLabel})`
    : null;
  const rows: Indicator[] = [bmi];
  if (waist) rows.push({ label: "Cintura", row: waist, tones: WAIST_TONES, unit: "cm", decimals: 1, source: datesOf("waistCm") });
  if (waistHipRatio) rows.push({ label: "Índice cintura/cadera", row: waistHipRatio, tones: WAIST_HIP_TONES, decimals: 2, reference: waistHipRatio.thresholdText && capitalize(waistHipRatio.thresholdText), source: datesOf("waistCm", "hipCm") });
  if (waistToHeight) rows.push({ label: "Cintura/talla", row: waistToHeight, tones: HEALTHY_TONES, decimals: 2, reference: "Saludable: <0,50", source: datesOf("waistCm", "heightCm") });
  if (conicity) rows.push({ label: "Índice de conicidad", row: conicity, tones: HEALTHY_TONES, decimals: 2, reference: "Saludable: <1,4", source: datesOf("waistCm", "weightKg", "heightCm") });
  if (bodyFat) {
    rows.push({
      label: "% de grasa estimado",
      row: bodyFat.status === "ok" ? { status: "unclassified", value: bodyFat.value, note: "Deurenberg, estimación poblacional" } : bodyFat,
      unit: "%",
      decimals: 1,
      source: null,
      extra: measuredText,
    });
  }

  return (
    <ConsultationBlock title={TITLE} description={description}>
      <Indicators rows={rows} />

      <h3 className="mb-1.5 mt-7 text-callout text-muted-foreground">Peso ideal</h3>
      {idealWeights ? (
        <>
          <dl className="grid gap-x-10 text-callout sm:grid-cols-2">
            {idealWeights.map((row) => (
              <div key={row.formula} className="flex items-baseline justify-between gap-4 py-1.5">
                <dt>{row.label}</dt>
                <dd className="shrink-0 font-medium tabular-nums">
                  {row.valueKg !== null ? (
                    <Quantity value={row.valueKg} unit="kg" decimals={1} />
                  ) : (
                    <span className="font-normal text-muted-foreground">{row.note}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {diagnosis.percentOfIdealDevine !== null ? (
            <p className="mt-2 text-callout tabular-nums text-muted-foreground">{DIAGNOSIS_TEXT.percentOfIdeal(diagnosis.percentOfIdealDevine)}</p>
          ) : null}
        </>
      ) : (
        <p className="text-callout text-muted-foreground">{DIAGNOSIS_TEXT.missingHeight}</p>
      )}

      {diagnosis.adjustedWeightSuggestion ? (
        <Alert tone="warning" className="mt-4 rounded-2xl">
          {DIAGNOSIS_TEXT.adjustedWeightAlert(diagnosis.adjustedWeightSuggestion.adjustedKg)}
        </Alert>
      ) : null}
    </ConsultationBlock>
  );
}

interface Indicator {
  label: string;
  row: DiagnosisRow<string> | GrowthRow<string>;
  /** Color de cada clasificación; sin esto, el dato no se clasifica. */
  tones?: Record<string, Tone>;
  unit?: string;
  decimals: number;
  reference?: string | null;
  /** Fecha de los datos que vienen de otra consulta. */
  source: string | null;
  extra?: string | null;
}

const DOT: Record<Tone, string> = { success: "bg-success", warning: "bg-warning", danger: "bg-destructive" };

/** Lo que se pudo calcular, en grande; lo que no, en una línea que dice qué falta cargar. */
function Indicators({ rows }: { rows: Indicator[] }) {
  const missing = missingIndicatorsText(rows.flatMap(({ label, row }) => (row.status === "missing" ? [{ label, note: row.note }] : [])));
  const known = rows.filter(({ row }) => row.status !== "missing");
  return (
    <>
      {known.length > 0 ? (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3">
          {known.map((indicator) => <IndicatorTile key={indicator.label} {...indicator} />)}
        </dl>
      ) : null}
      {missing.length > 0 ? (
        <div className={known.length > 0 ? "mt-5 text-callout text-muted-foreground" : "text-callout text-muted-foreground"}>
          {missing.map((text) => <p key={text}>{text}</p>)}
        </div>
      ) : null}
    </>
  );
}

function IndicatorTile({ label, row, tones, unit, decimals, reference, source, extra }: Indicator) {
  if (row.status === "missing") return null;
  const detail = [
    "z" in row ? growthZText(row.z, "percentileText" in row ? row.percentileText : "") : null,
    row.status === "classified" ? reference : null,
    source,
    extra,
  ].filter(Boolean);
  return (
    <div className="min-w-0">
      <dt className="text-subheadline text-muted-foreground">{label}</dt>
      <dd>
        <span className="block text-title-1 font-semibold tabular-nums tracking-[-0.03em]">
          {fixedDecimals(row.value, decimals)}
          {unit ? <span className="ml-1 text-callout font-medium tracking-normal">{unit}</span> : null}
        </span>
        {row.status === "classified" ? (
          <span className="mt-0.5 flex items-baseline gap-1.5 text-callout font-medium">
            <span aria-hidden className={cn("size-2 shrink-0 rounded-full", DOT[tones?.[row.classKey] ?? "warning"])} />
            {row.classLabel}
          </span>
        ) : "note" in row && row.note ? (
          <span className={cn("mt-0.5 block text-pretty text-subheadline", row.status === "implausible" ? "font-medium text-warning" : "text-muted-foreground")}>{row.note}</span>
        ) : null}
        {detail.map((text) => <span key={text} className="block text-subheadline tabular-nums text-muted-foreground">{text}</span>)}
      </dd>
    </div>
  );
}
