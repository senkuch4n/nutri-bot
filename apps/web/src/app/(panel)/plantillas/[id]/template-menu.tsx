"use client";

import { useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/confirm";
import { Modal } from "@/components/modal";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { deleteTemplateAction, updateTemplateAction } from "../actions";
import { TemplateMetaForm } from "./template-meta-form";

/** Lo que se hace con la plantilla entera: sumarle una comida, cambiarle el nombre o las notas, y borrarla. */
export function TemplateMenu({ id, title, notes, onAddMeal }: { id: string; title: string; notes: string | null; onAddMeal: () => void }) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [deleting, startDelete] = useTransition();

  // La confirmación se pide fuera de la transición: ver el aviso de useConfirm.
  async function remove() {
    const ok = await confirm({
      title: "¿Borrar esta plantilla?",
      description: "No afecta los planes ya creados a partir de ella. Esta acción no se puede deshacer.",
      confirmLabel: "Borrar plantilla",
    });
    if (ok) startDelete(() => deleteTemplateAction(id));
  }

  return (
    <>
      <p role="status" className="ml-auto text-callout text-foreground/80">{deleting ? "Borrando…" : null}</p>
      <MoreActionsMenu
        label="Más opciones de la plantilla"
        className="rounded-full text-foreground [&_svg]:!size-[1.125rem]"
        actions={[
          { key: "meal", label: "Agregar comida", icon: <Plus />, onSelect: onAddMeal },
          { key: "meta", label: "Nombre y notas", icon: <Pencil />, onSelect: () => setEditing(true) },
          { key: "delete", label: "Borrar plantilla", icon: <Trash2 />, destructive: true, onSelect: remove },
        ]}
      />
      <Modal
        open={editing}
        onClose={() => setEditing(false)}
        title="Nombre y notas"
        description="Se copian al plan cuando la aplicás a un paciente."
      >
        {/* El diálogo va en un portal: no hereda el acento negro de la pantalla. */}
        <div className="ink-accent">
          <TemplateMetaForm
            action={updateTemplateAction.bind(null, id)}
            defaults={{ title, notes: notes ?? "" }}
            onDone={() => setEditing(false)}
          />
        </div>
      </Modal>
    </>
  );
}
