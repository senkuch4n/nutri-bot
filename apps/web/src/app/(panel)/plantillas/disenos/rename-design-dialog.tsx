"use client";

import { useState, useTransition } from "react";
import { DESIGN_TEXT, validateDesignName } from "@nutri-bot/core/document-design";
import { MorphModal } from "@/components/morph-modal";
import { Button, Field, FormError, Input } from "@/components/ui";
import { notify } from "@/lib/notify";
import { renameDocumentDesignAction } from "./actions";

const selectName = (content: HTMLElement) => {
  const field = content.querySelector<HTMLInputElement>("input[name=name]");
  field?.focus({ preventScroll: true });
  field?.select();
};

/** `origin`: el botón de donde nace; null, cerrado. */
export function RenameDesignDialog({ design, origin, onClose }: { design: { id: string; name: string }; origin: HTMLElement | null; onClose: () => void }) {
  return (
    <MorphModal open={origin !== null} onClose={onClose} origin={origin} title="Renombrar diseño" onOpenAutoFocus={selectName} className="w-[min(100%,26rem)] [--tall:11.5rem]">
      <RenameForm design={design} onClose={onClose} />
    </MorphModal>
  );
}

function RenameForm({ design, onClose }: { design: { id: string; name: string }; onClose: () => void }) {
  const [name, setName] = useState(design.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <form
      className="flex min-h-0 flex-1 flex-col pt-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const valid = validateDesignName(name);
        setNameError(valid.ok ? null : DESIGN_TEXT.nameInvalid);
        setError(null);
        if (!valid.ok) return;
        startTransition(async () => {
          const res = await renameDocumentDesignAction({ id: design.id, name: valid.name });
          if (res.ok) {
            notify.saved("Nombre cambiado");
            onClose();
          } else if (res.error === DESIGN_TEXT.nameInvalid) setNameError(res.error);
          else setError(res.error);
        });
      }}
    >
      <div className="-mx-1 min-h-0 flex-1 space-y-3 overflow-y-auto px-1 pb-1">
        <Field label="Nombre" error={nameError ?? undefined}>
          <Input name="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="off" aria-invalid={nameError ? true : undefined} />
        </Field>
        <FormError message={error} />
      </div>
      <div className="flex shrink-0 justify-end pt-3">
        <Button type="submit" loading={pending} className="rounded-full px-4 max-md:h-11">Guardar</Button>
      </div>
    </form>
  );
}
