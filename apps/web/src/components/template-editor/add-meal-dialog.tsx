"use client";

import { useRef, useState } from "react";
import { addTemplateMealAction } from "@/app/(panel)/plantillas/actions";
import { Modal } from "@/components/modal";
import { SubmitButton } from "@/components/submit-button";
import { Button, Field, Input } from "@/components/ui";

/** Agrega la comida, o devuelve qué falta: la action ignora un nombre en blanco sin avisar. */
export async function addMealFromForm(formData: FormData, add: (formData: FormData) => Promise<void>): Promise<string | null> {
  if (!String(formData.get("name") ?? "").trim()) return "Poné un nombre.";
  await add(formData);
  return null;
}

interface AddMealProps {
  onClose: () => void;
  onAdded: () => void;
  templateId: string;
}

export function AddMealDialog({ open, ...form }: AddMealProps & { open: boolean }) {
  return (
    <Modal open={open} onClose={form.onClose} title="Agregar comida">
      <AddMealForm {...form} />
    </Modal>
  );
}

function AddMealForm({ templateId, onClose, onAdded }: AddMealProps) {
  const [error, setError] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  async function submit(formData: FormData) {
    const missing = await addMealFromForm(formData, addTemplateMealAction);
    if (!missing) {
      onAdded();
      return onClose();
    }
    setError(missing);
    nameRef.current?.focus();
  }

  return (
    // El diálogo va en un portal: no hereda el acento negro de la pantalla. noValidate: el aviso es el del campo.
    <form action={submit} noValidate className="ink-accent space-y-4">
      <input type="hidden" name="templateId" value={templateId} />
      <Field label="Nombre" error={error ?? undefined}>
        <Input
          ref={nameRef}
          name="name"
          required
          maxLength={60}
          autoComplete="off"
          placeholder="Ej: Desayuno"
          aria-invalid={error ? true : undefined}
          onChange={() => setError(null)}
        />
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <SubmitButton pendingLabel="Agregando…">Agregar</SubmitButton>
      </div>
    </form>
  );
}
