"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import {
  MEASURE_NAME_MAX,
  MEASURE_SUGGESTIONS,
  MEASURE_TEXT,
  measurePreview,
  parseEsArNumber,
  validateMeasure,
  type MeasureInput,
} from "@nutri-bot/core";
import { createFoodMeasureAction, updateFoodMeasureAction } from "@/app/(panel)/food-measure-actions";
import { BrandSurface } from "@/components/brand-surface";
import { MorphModal } from "@/components/morph-modal";
import { NumberInput } from "@/components/number-input";
import { Alert, Button, Field, Input } from "@/components/ui";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import type { FoodMeasureView, MeasureFieldErrors, MeasurePrefill } from "./types";

export interface MeasureDialogFood {
  id: string;
  name: string;
  kcalPer100: number;
}

/** Lee los gramos del campo: acepta "180", "12,5" y "12.5" (el input numérico manda punto). */
function readGrams(text: string): number | null {
  const parsed = parseEsArNumber(text.trim().replace(".", ","));
  return parsed.ok ? parsed.value : Number.NaN;
}

/**
 * HU-018d (SDD 7.3): cuadro "Agregar medida" / "Editar medida". Lo usan la ficha del alimento y el
 * editor del plan y de Plantillas; nace del botón que lo abre. Sugerencias, gramos de una medida, vista
 * previa en vivo con el plural automático y un campo de plural opcional. Valida en el cliente con las mismas reglas que el
 * server (validateMeasure de core).
 */
export function MeasureFormDialog({
  open,
  onClose,
  origin,
  food,
  initial,
  onSaved,
  savedMessage = MEASURE_TEXT.saved,
}: {
  open: boolean;
  onClose: () => void;
  /** El botón que lo abre. */
  origin: HTMLElement | null;
  food: MeasureDialogFood;
  /** Una medida existente (editar) o solo un nombre para prellenar (nueva). */
  initial?: FoodMeasureView | MeasurePrefill;
  onSaved: (measure: FoodMeasureView) => void;
  /** Toast al guardar: "Medida guardada" (ficha) o "Medida guardada en …" (editor). */
  savedMessage?: string;
}) {
  const editing = initial && "id" in initial ? initial : null;
  return (
    <MorphModal
      open={open}
      onClose={onClose}
      origin={origin}
      title={editing ? MEASURE_TEXT.dialogEdit : MEASURE_TEXT.dialogNew}
      className="w-[min(100%,32rem)] [--tall:31rem]"
    >
      {/* El contenido se monta al abrir (Radix): cada apertura arranca con los datos de `initial`. */}
      <MeasureFormBody food={food} initial={initial} onClose={onClose} onSaved={onSaved} savedMessage={savedMessage} />
    </MorphModal>
  );
}

export function MeasureFormBody({
  food,
  initial,
  onClose,
  onSaved,
  savedMessage,
}: {
  food: MeasureDialogFood;
  initial?: FoodMeasureView | MeasurePrefill;
  onClose: () => void;
  onSaved: (measure: FoodMeasureView) => void;
  savedMessage: string;
}) {
  const editing = initial && "id" in initial ? initial : null;
  const [name, setName] = useState(initial?.name ?? "");
  const initialGrams = editing ? editing.grams : initial && "grams" in initial ? initial.grams : undefined;
  const [gramsText, setGramsText] = useState(initialGrams !== undefined ? String(initialGrams) : "");
  const [plural, setPlural] = useState(editing?.plural ?? "");
  const [pluralOpen, setPluralOpen] = useState(Boolean(editing?.plural));
  const [errors, setErrors] = useState<MeasureFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const gramsRef = useRef<HTMLInputElement>(null);

  const input: MeasureInput = { name, plural: plural.trim() === "" ? null : plural, grams: readGrams(gramsText) };
  const preview = measurePreview(input, food);

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    const issues = validateMeasure(input);
    if (issues.length > 0) {
      setErrors(Object.fromEntries(issues.map((i) => [i.field, i.message])));
      setServerError(null);
      return;
    }
    setErrors({});
    setServerError(null);
    startTransition(async () => {
      const fields = { name: input.name, plural: input.plural, grams: input.grams };
      const result = editing
        ? await updateFoodMeasureAction({ measureId: editing.id, ...fields })
        : await createFoodMeasureAction({ foodId: food.id, ...fields });
      if (result.ok) {
        notify.saved(savedMessage);
        onSaved(result.measure);
        onClose();
        return;
      }
      setErrors(result.fieldErrors ?? {});
      setServerError(result.error ?? null);
    });
  }

  return (
    <form onSubmit={save} noValidate className="flex min-h-0 flex-1 flex-col pt-4">
      {/* Siempre está: lo que se va escribiendo no mueve los campos, y se ve al bajar. */}
      <BrandSurface className="shrink-0 rounded-2xl p-4 more-contrast:border more-contrast:border-input [&>.brand-cloud]:opacity-50">
        <div aria-live="polite" className="tabular-nums">
          <p className="font-medium [overflow-wrap:anywhere]">{preview ? preview.one : food.name}</p>
          <p className="text-subheadline text-foreground/80 [overflow-wrap:anywhere]">{preview ? preview.two : "Elegí una medida y cuánto pesa."}</p>
        </div>
      </BrandSurface>
      <div className="-mx-1 mt-4 min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-1 py-1 max-md:-mx-4 max-md:px-4">
        <div className="grid gap-4 max-md:[&_input]:h-11 md:grid-cols-[minmax(0,1fr)_11rem]">
          <Field label={MEASURE_TEXT.nameLabel} error={errors.name}>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={MEASURE_TEXT.namePlaceholder}
              maxLength={MEASURE_NAME_MAX}
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
            />
          </Field>
          <Field label={MEASURE_TEXT.gramsLabel} hint={MEASURE_TEXT.gramsHint} error={errors.grams}>
            <NumberInput
              ref={gramsRef}
              unit="g"
              step="0.1"
              min="0.1"
              max="2000"
              inputMode="decimal"
              value={gramsText}
              onChange={(e) => setGramsText(e.target.value)}
              aria-invalid={errors.grams ? true : undefined}
            />
          </Field>
        </div>

        <div role="group" aria-label={MEASURE_TEXT.suggestionsLabel} className="flex flex-wrap gap-1.5 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-4 max-md:[scrollbar-width:none]">
          {MEASURE_SUGGESTIONS.map((s) => (
            <button
              key={s.name}
              type="button"
              onClick={() => {
                setName(s.name);
                gramsRef.current?.focus();
              }}
              aria-pressed={name.trim() === s.name}
              className={cn(
                "press inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full px-3 text-subheadline transition-colors duration-hover ease-out-soft max-md:h-11 max-md:px-3.5",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                name.trim() === s.name
                  ? "bg-foreground text-background"
                  : "bg-muted text-foreground hover:bg-fill-hover",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        {pluralOpen ? (
          <Field label={MEASURE_TEXT.pluralLabel} hint={MEASURE_TEXT.pluralHint} error={errors.plural}>
            <Input
              value={plural}
              onChange={(e) => setPlural(e.target.value)}
              maxLength={MEASURE_NAME_MAX}
              autoComplete="off"
              aria-invalid={errors.plural ? true : undefined}
              className="max-md:h-11"
            />
          </Field>
        ) : (
          <Button
            type="button"
            variant="ghost"
            className="-ml-2.5 rounded-full px-2.5 text-muted-foreground hover:text-foreground max-md:h-11"
            onClick={() => setPluralOpen(true)}
          >
            {MEASURE_TEXT.pluralLink}
          </Button>
        )}

        {serverError ? <Alert tone="danger">{serverError}</Alert> : null}
      </div>

      <div className="flex shrink-0 justify-end pt-3">
        <Button type="submit" loading={pending} className="rounded-full px-4 max-md:h-11">
          {MEASURE_TEXT.save}
        </Button>
      </div>
    </form>
  );
}
