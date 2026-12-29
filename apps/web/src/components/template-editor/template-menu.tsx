"use client";

import { useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { deleteTemplateAction } from "@/app/(panel)/plantillas/actions";
import { Insist } from "@/app/(panel)/plantillas/insist";
import { useMenus } from "@/app/(panel)/plantillas/menus-context";
import { useConfirm } from "@/components/confirm";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { notify } from "@/lib/notify";

/** Lo que se hace con el menú entero: sumarle una comida y borrarlo. El nombre y las notas se cambian escribiendo encima. */
export function TemplateMenu({ id, onAddMeal }: { id: string; onAddMeal: () => void }) {
  const confirm = useConfirm();
  const { saves } = useMenus();
  const [deleting, startDelete] = useTransition();

  // La confirmación se pide fuera de la transición: ver el aviso de useConfirm.
  async function remove() {
    const ok = await confirm({
      title: "¿Borrar este menú?",
      description: "Los planes que ya armaste con él no cambian. No se puede deshacer.",
      confirmLabel: "Borrar menú",
    });
    if (!ok) return;
    const forgotten = saves.forget(id);
    startDelete(async () => {
      try {
        await deleteTemplateAction(id);
      } catch (error) {
        unstable_rethrow(error); // Borrado: vuelve a la lista.
        forgotten.undo();
        notify.error("No se pudo borrar. Probá de nuevo.");
      }
    });
  }

  return (
    <>
      <Insist active={deleting} />
      {deleting ? <p role="status" className="shrink-0 animate-fade-in text-subheadline text-muted-foreground-vibrant">Borrando…</p> : null}
      <span data-tool className="pointer-events-auto">
        <MoreActionsMenu
          label="Más opciones del menú"
          className="rounded-full text-foreground lg:size-9 [&_svg]:!size-[1.125rem]"
          actions={[
            { key: "meal", label: "Agregar comida", icon: <Plus />, onSelect: onAddMeal },
            { key: "delete", label: "Borrar menú", icon: <Trash2 />, destructive: true, onSelect: remove },
          ]}
        />
      </span>
    </>
  );
}
