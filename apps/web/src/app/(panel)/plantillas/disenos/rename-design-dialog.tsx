"use client";

// HU-032a-2 (SDD 8.1 1f, frame 7:1864): renombrar un diseño, con el error de nombre inválido.
import { useState, useTransition } from "react";
import { DESIGN_TEXT, validateDesignName } from "@nutri-bot/core/document-design";
import { Modal } from "@/components/modal";
import { Button, Field, FormError, Input } from "@/components/ui";
import { notify } from "@/lib/notify";
import { renameDocumentDesignAction } from "./actions";

export function RenameDesignDialog({
  design,
  onClose,
}: {
  design: { id: string; name: string } | null;
  onClose: () => void;
}) {
  return (
    <Modal open={design !== null} onClose={onClose} title="Renombrar diseño">
      {design ? <RenameForm key={design.id} design={design} onClose={onClose} /> : null}
    </Modal>
  );
}

function RenameForm({ design, onClose }: { design: { id: string; name: string }; onClose: () => void }) {
  const [name, setName] = useState(design.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const valid = validateDesignName(name);
        if (!valid.ok) {
          setNameError(DESIGN_TEXT.nameInvalid);
          return;
        }
        setNameError(null);
        setError(null);
        startTransition(async () => {
          const res = await renameDocumentDesignAction({ id: design.id, name: valid.name });
          if (!res.ok) {
            if (res.error === DESIGN_TEXT.nameInvalid) setNameError(res.error);
            else setError(res.error);
            return;
          }
          notify.saved("Nombre cambiado");
          onClose();
        });
      }}
    >
      <Field label="Nombre" error={nameError ?? undefined}>
        <Input
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          autoComplete="off"
          autoFocus
          aria-invalid={nameError ? true : undefined}
        />
      </Field>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" loading={pending}>
          Guardar
        </Button>
      </div>
    </form>
  );
}
