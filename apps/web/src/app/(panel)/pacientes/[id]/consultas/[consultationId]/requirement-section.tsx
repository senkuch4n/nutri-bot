"use client";

import { useState } from "react";
import { Calculator, Pencil, Trash2 } from "lucide-react";
import {
  REQUIREMENT_TEXT,
  draftFromPrescription,
  formatDecimalEs,
  formatMacroAmount,
  prescriptionFormulaLine,
  prescriptionWeightLine,
  type PrescriptionSnapshot,
} from "@nutri-bot/core";
import { useConfirm } from "@/components/confirm";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { Alert, Button, ButtonLink } from "@/components/ui";
import { UNDO_TEXT, prescriptionDeletionKey, useDeferredDelete, usePendingDeletion } from "@/lib/deferred-delete";
import { FormulaDataForm, type FormulaDataValues } from "../../formula-data-form";
import { FormulaDataSheet } from "../../formula-data-sheet";
import { deletePrescriptionAction } from "../../prescription-actions";
import { ConsultationBlock, QUIET_PILL, SOFT_PANEL } from "./consultation-block";
import { RequirementCalculator, type CalculatorProps } from "./requirement-calculator";
import "../../ficha.css";

const TITLE = "Calorías y nutrientes";

/** Sección "Calorías y nutrientes" del detalle de la consulta (HU-004, 7.3; nombre de HU-017c): vacío,
 *  calculando o resumen. Adentro, la calculadora conserva sus términos clínicos (D11a). */
export function RequirementSection({
  patientId,
  consultationId,
  blockingMessage,
  missingSex,
  missingBirthDate,
  formulaValues,
  calculator,
  prescription,
  prescriptionId,
  bodyFatDateLabel,
}: {
  patientId: string;
  consultationId: string;
  blockingMessage: string | null;
  missingSex: boolean;
  missingBirthDate: boolean;
  formulaValues: FormulaDataValues;
  calculator: CalculatorProps | null;
  prescription: PrescriptionSnapshot | null;
  /** Id de la fila (null si no hay): la key del borrado diferido va por este id. */
  prescriptionId: string | null;
  bodyFatDateLabel: string | null;
}) {
  const [mode, setMode] = useState<"view" | "edit">("view");
  const confirm = useConfirm();
  const deferDelete = useDeferredDelete();
  // HU-017c-3: mientras corre el plazo de "Deshacer", el cálculo se ve como borrado. La key va por el id
  // de la prescripción (ronda 2 de 017c-4): un cálculo nuevo, guardado mientras la key vieja sigue
  // oculta por `releaseAfterMs`, tiene otro id y se ve. Cuando la página trae `prescription === null`,
  // la key es la vacía y "Calcular requerimiento" se libera (R5).
  const deletionKey = prescriptionDeletionKey(prescriptionId);
  const deleting = usePendingDeletion(deletionKey);

  // Confirmación en el handler, fuera de toda transición (React 19: si no, deadlock).
  async function handleDelete() {
    const ok = await confirm({
      title: REQUIREMENT_TEXT.deleteConfirmTitle,
      description: REQUIREMENT_TEXT.deleteConfirmDescription,
      confirmLabel: UNDO_TEXT.calculation.confirmLabel,
    });
    if (!ok) return;
    deferDelete({
      key: deletionKey,
      message: REQUIREMENT_TEXT.deleted,
      undoneMessage: UNDO_TEXT.calculation.undone,
      commit: () => deletePrescriptionAction(patientId, consultationId),
    });
  }

  const blocking = blockingMessage ? (
    <div className="space-y-3">
      <Alert tone="warning" className="rounded-2xl">{blockingMessage}</Alert>
      {missingSex || missingBirthDate ? (
        <div className="flex flex-wrap gap-2">
          {missingSex ? (
            <FormulaDataSheet
              trigger={
                <Button type="button" variant="ghost" className={QUIET_PILL}>
                  Completar datos para cálculos
                </Button>
              }
            >
              <FormulaDataForm patientId={patientId} values={formulaValues} />
            </FormulaDataSheet>
          ) : null}
          {missingBirthDate ? (
            <ButtonLink href={`/pacientes/${patientId}?editar=datos`} variant="ghost" className={QUIET_PILL}>
              Editar datos
            </ButtonLink>
          ) : null}
        </div>
      ) : null}
    </div>
  ) : null;

  if (mode === "edit" && calculator) {
    const editing = prescription !== null;
    return (
      <ConsultationBlock title={TITLE} description="Se recalcula al cambiar cualquier dato.">
        <div className={`plan-form soft-fields ${SOFT_PANEL}`}>
        <RequirementCalculator
          patientId={patientId}
          consultationId={consultationId}
          calculator={calculator}
          initialDraft={editing ? draftFromPrescription(prescription, calculator.ctx) : calculator.initialDraft}
          vctInitiallyTouched={editing}
          onDone={() => setMode("view")}
        />
        </div>
      </ConsultationBlock>
    );
  }

  if (prescription === null || deleting) {
    const waitId = `${consultationId}-calculo-espera`;
    // Solo se espera mientras el cálculo borrado sigue en la página (plazo de "Deshacer" o commit en curso).
    const waitingUndo = deleting && prescription !== null;
    return (
      <ConsultationBlock
        title={TITLE}
        description={REQUIREMENT_TEXT.emptyInConsultation}
        actions={
          // Mientras corre el "Deshacer" el cálculo todavía existe: uno nuevo se borraría con él.
          <Button
            type="button"
            variant="ghost"
            className={QUIET_PILL}
            disabled={calculator === null || waitingUndo}
            aria-describedby={waitingUndo ? waitId : undefined}
            onClick={() => setMode("edit")}
          >
            <Calculator aria-hidden />
            Calcular requerimiento
          </Button>
        }
      >
        {blocking || waitingUndo ? (
          <div className="space-y-3">
            {blocking}
            {waitingUndo ? (
              <p id={waitId} className="text-footnote text-muted-foreground">
                Vas a poder calcular de nuevo cuando se cierre el aviso de “Deshacer”.
              </p>
            ) : null}
          </div>
        ) : null}
      </ConsultationBlock>
    );
  }

  return (
    <ConsultationBlock
      title={TITLE}
      actions={
        <>
          <Button
            type="button"
            variant="ghost"
            className={QUIET_PILL}
            disabled={calculator === null}
            onClick={() => setMode("edit")}
          >
            <Pencil aria-hidden />
            Editar cálculo
          </Button>
          <MoreActionsMenu
            label="Más opciones del cálculo"
            actions={[
              {
                key: "borrar",
                label: UNDO_TEXT.calculation.confirmLabel,
                icon: <Trash2 />,
                destructive: true,
                onSelect: handleDelete,
              },
            ]}
          />
        </>
      }
    >
      {blocking ? <div className="mb-4">{blocking}</div> : null}
      <PrescriptionSummary prescription={prescription} bodyFatDateLabel={bodyFatDateLabel} />
    </ConsultationBlock>
  );
}

type MacroRow = { key: string; label: string; percent: number; grams: number; gramsPerKg: number };

function PrescriptionSummary({
  prescription: p,
  bodyFatDateLabel,
}: {
  prescription: PrescriptionSnapshot;
  bodyFatDateLabel: string | null;
}) {
  const usesBodyFat = p.bmrFormula === "KATCH_MCARDLE" || p.bmrFormula === "CUNNINGHAM";
  const bodyFatLine =
    usesBodyFat && p.bodyFatPercent !== null
      ? `con ${formatDecimalEs(p.bodyFatPercent, 1)} % de grasa ${
          p.bodyFatSource === "DEURENBERG" ? "(estimado, Deurenberg)" : `(bioimpedancia ${bodyFatDateLabel ?? ""})`
        }`
      : null;

  const weight = p.weightUsedKg;
  const rows: MacroRow[] = [
    { key: "protein", label: "Proteínas", percent: p.proteinPercent, grams: p.proteinG, gramsPerKg: p.proteinG / weight },
    { key: "fat", label: "Grasas", percent: p.fatPercent, grams: p.fatG, gramsPerKg: p.fatG / weight },
    { key: "carb", label: "Carbohidratos", percent: p.carbPercent, grams: p.carbG, gramsPerKg: p.carbG / weight },
  ];
  const perKg = p.weightBasis === "ADJUSTED" ? "g/kg de peso ajustado" : "g/kg";

  return (
    <div className={`plan-form ${SOFT_PANEL}`}>
      <p className="text-[2.75rem] font-semibold leading-none tracking-[-0.04em] tabular-nums">
        {formatDecimalEs(p.prescribedVctKcal, 0)}
        <span className="ml-1.5 text-title-3 font-medium tracking-tight">kcal por día</span>
      </p>
      {p.prescribedVctKcal !== p.calculatedVctKcal ? (
        <p className="mt-1.5 text-callout tabular-nums text-muted-foreground">Calculado: {formatMacroAmount(p.calculatedVctKcal, "kcal")}</p>
      ) : null}
      <dl aria-label="Macronutrientes indicados" className="mt-5 grid gap-x-6 gap-y-4 sm:grid-cols-3">
        {rows.map((r) => (
          <div key={r.key} className="min-w-0">
            <dt className="text-subheadline text-muted-foreground">{r.label}</dt>
            <dd className="tabular-nums">
              <span className="block text-title-3">{formatMacroAmount(r.grams, "g")}</span>
              <span className="block text-subheadline text-muted-foreground">
                {formatDecimalEs(r.percent, 1)} %, {formatDecimalEs(Math.round(r.gramsPerKg * 10) / 10, 1)} {perKg}
              </span>
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 space-y-0.5 text-callout tabular-nums text-muted-foreground">
        <p>{prescriptionFormulaLine(p)}</p>
        <p>{prescriptionWeightLine(p)}</p>
        {bodyFatLine ? <p>{bodyFatLine}</p> : null}
      </div>
    </div>
  );
}
