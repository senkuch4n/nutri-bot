"use client";

import { useActionState, useEffect } from "react";
import { Button, Field, FormError, Input, Textarea } from "@/components/ui";
import { useActionToast } from "@/lib/notify";
import type { TemplateState } from "../actions";

const initial: TemplateState = { ok: false };

export function TemplateMetaForm({
  action,
  defaults,
  onDone,
}: {
  action: (prev: TemplateState, formData: FormData) => Promise<TemplateState>;
  defaults: { title: string; notes: string };
  /** Al guardar o cancelar. */
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, initial);
  useActionToast(state, { success: "Plantilla guardada" });
  useEffect(() => {
    if (state.ok) onDone();
    // Solo cuando llega un resultado: `onDone` cambia en cada render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form action={formAction} className="space-y-4">
      <Field label="Título">
        <Input name="title" defaultValue={defaults.title} required />
      </Field>
      <Field label="Notas">
        <Textarea name="notes" rows={3} defaultValue={defaults.notes} />
      </Field>
      <FormError message={state.error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancelar
        </Button>
        <Button type="submit" loading={pending}>
          {pending ? "Guardando…" : "Guardar"}
        </Button>
      </div>
    </form>
  );
}
