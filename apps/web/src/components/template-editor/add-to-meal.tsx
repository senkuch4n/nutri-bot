"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { RECIPE_PICKER_TEXT } from "@nutri-bot/core";
import { addTemplateMealItemAction } from "@/app/(panel)/plantillas/actions";
import { AddFoodForm } from "@/components/food-measures/add-food-form";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { SubmitButton } from "@/components/submit-button";
import { Button, Field, Input, cn } from "@/components/ui";

/** Acción secundaria de lo que se está leyendo: gris hasta que se la apunta. */
export const QUIET_BUTTON =
  "rounded-full px-2.5 text-muted-foreground hover:bg-overlay-hover hover:text-foreground max-lg:h-11 more-contrast:text-foreground";

/** Un solo «Agregar» por comida: elige qué, y el formulario se abre en el mismo lugar. */
export function AddToMeal({
  mealId,
  templateId,
  weekday,
  where,
  submitLabel,
  onAddRecipe,
}: {
  mealId: string;
  templateId: string;
  /** "" = todos los días. */
  weekday: string;
  where: string;
  submitLabel: string;
  onAddRecipe: () => void;
}) {
  const [adding, setAdding] = useState<"food" | "text" | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (adding) panelRef.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
    else if (opened.current) buttonRef.current?.focus();
    opened.current = adding !== null;
  }, [adding]);

  if (!adding) {
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button ref={buttonRef} data-add-to-meal type="button" variant="ghost" aria-label={`Agregar a ${where}`} className={cn(QUIET_BUTTON, "-ml-2.5")}>
            <Plus aria-hidden />
            Agregar
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onSelect={() => setAdding("food")}>Alimento</DropdownMenuItem>
          <DropdownMenuItem onSelect={onAddRecipe}>{RECIPE_PICKER_TEXT.itemBadge}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setAdding("text")}>Texto libre</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <div
      ref={panelRef}
      className="-mx-3 mt-1 animate-rise-in rounded-[1.375rem] bg-muted p-3 pb-4 max-lg:bg-background more-contrast:border more-contrast:border-input motion-reduce:animate-fade-in"
    >
      <div className="mb-1 flex items-center justify-between">
        <h3 className="font-medium">{adding === "food" ? "Agregar alimento" : "Agregar texto libre"}</h3>
        <Button type="button" variant="ghost" size="icon" aria-label="Cerrar" onClick={() => setAdding(null)} className="-mr-1 rounded-full text-muted-foreground">
          <X aria-hidden />
        </Button>
      </div>
      {adding === "food" ? (
        // El título ya está arriba.
        <div className="[&>form>h3]:sr-only [&>form]:mt-0">
          <AddFoodForm
            key={weekday}
            mealId={mealId}
            ownerField="templateId"
            ownerId={templateId}
            weekday={weekday}
            submitLabel={submitLabel}
            addItemAction={addTemplateMealItemAction}
          />
        </div>
      ) : (
        <AddText key={weekday} submitLabel={submitLabel}>
          <input type="hidden" name="mealId" value={mealId} />
          <input type="hidden" name="templateId" value={templateId} />
          <input type="hidden" name="weekday" value={weekday} />
        </AddText>
      )}
    </div>
  );
}

function AddText({ submitLabel, children }: { submitLabel: string; children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const textRef = useRef<HTMLInputElement>(null);

  async function submit(formData: FormData) {
    await addTemplateMealItemAction(formData);
  }
  // En onSubmit y no en la action: React vacía el formulario después de una action, y se perdería la nota.
  function check(event: FormEvent<HTMLFormElement>) {
    const missing = freeTextError(new FormData(event.currentTarget));
    setError(missing);
    if (!missing) return;
    event.preventDefault();
    textRef.current?.focus();
  }

  return (
    <form action={submit} onSubmit={check} noValidate className="space-y-4">
      {children}
      <Field label="Texto" hint="Sin kcal: no suma al día." error={error ?? undefined}>
        <Input
          ref={textRef}
          name="customLabel"
          required
          autoComplete="off"
          placeholder="Ej: Ensalada a gusto"
          aria-invalid={error ? true : undefined}
          onChange={() => setError(null)}
        />
      </Field>
      <Field label="Nota" hint="Opcional">
        <Input name="notes" autoComplete="off" />
      </Field>
      <SubmitButton variant="secondary" size="lg" pendingLabel="Agregando…">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}

/** En blanco, qué falta: la action lo ignora sin avisar. */
export function freeTextError(formData: FormData): string | null {
  return String(formData.get("customLabel") ?? "").trim() ? null : "Escribí el texto.";
}
