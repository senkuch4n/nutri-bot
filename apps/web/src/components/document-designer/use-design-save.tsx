"use client";

// Guardar un diseño, igual en los dos editores: guardado a mano, conflicto con otra sesión (recargar o guardar como copia)
// y aviso al salir con cambios sin guardar.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { validateDesignName, type DesignContent } from "@nutri-bot/core/document-design";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { saveDocumentDesignAction, saveDocumentDesignAsCopyAction } from "@/app/(panel)/plantillas/disenos/actions";
import { notify } from "@/lib/notify";
import { ConflictDialog } from "./conflict-dialog";
import type { SaveStatus } from "./designer-topbar";
import { LeaveDialog } from "./leave-dialog";
import { useUnsavedGuard } from "./unsaved-guard";

const GALLERY = "/plantillas/disenos";

export function useDesignSave<T extends DesignContent>({ design, doc, name, revision, dirty, prepare, check, onSaved, onReload }: {
  /** Lo que mandó el servidor. */
  design: { id: string; name: string; revision: number; content: T };
  doc: T;
  name: string;
  /** Última revisión guardada. */
  revision: number;
  dirty: boolean;
  /** Último retoque antes de mandarlo. */
  prepare?: (doc: T) => T;
  /** Por qué no se puede guardar, si no se puede. */
  check?: (doc: T) => string | null;
  /** `saved`: lo que se mandó (si se siguió editando mientras tanto, eso queda sin guardar). */
  onSaved: (revision: number, saved: { doc: T; name: string }) => void;
  onReload: (design: { name: string; revision: number; content: T }) => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const awaitingReload = useRef(false);
  const reloaded = useRef(onReload);
  reloaded.current = onReload;

  // Quien pregunta espera la respuesta: `true` es salir.
  const [leaving, setLeaving] = useState(false);
  const answer = useRef<((leave: boolean) => void) | null>(null);
  const confirmLeave = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        // Si había otra pregunta pendiente, se cierra como «me quedo».
        answer.current?.(false);
        answer.current = resolve;
        setLeaving(true);
      }),
    [],
  );
  function settle(leave: boolean) {
    setLeaving(false);
    answer.current?.(leave);
    answer.current = null;
  }
  const guard = useUnsavedGuard(dirty, confirmLeave);

  // "Recargar" (conflicto): cuando llegan los datos nuevos del servidor, se reemplaza todo.
  useEffect(() => {
    if (!awaitingReload.current) return;
    awaitingReload.current = false;
    reloaded.current(design);
  }, [design]);

  const ready = prepare ?? ((x: T) => x);

  /** `true` si quedó guardado. */
  async function save(): Promise<boolean> {
    if (saving) return false;
    const valid = validateDesignName(name);
    if (!valid.ok) {
      notify.error(DESIGN_TEXT.nameInvalid);
      return false;
    }
    const problem = check?.(ready(doc));
    if (problem) {
      notify.error(problem);
      return false;
    }
    const sent = { doc, name };
    setSaving(true);
    try {
      const res = await saveDocumentDesignAction({ id: design.id, expectedRevision: revision, name: valid.name, content: ready(doc) });
      if (res.ok) {
        onSaved(res.revision, sent);
        notify.saved(DESIGN_TEXT.saved);
        return true;
      }
      if (res.code === "conflict") setConflict(true);
      else if (res.code === "invalid") notify.error(res.error);
      else notify.error(DESIGN_TEXT.saveFailed);
    } catch {
      // Red caída u otro error: lo editado queda como está.
      notify.error(DESIGN_TEXT.saveFailed);
    } finally {
      setSaving(false);
    }
    return false;
  }

  async function saveAsCopy() {
    setConflict(false);
    setSaving(true);
    try {
      const res = await saveDocumentDesignAsCopyAction({ sourceId: design.id, name, content: ready(doc) });
      if (!res.ok) {
        notify.error(res.error);
        return;
      }
      guard.release();
      notify.saved("Guardaste tus cambios en una copia");
      router.push(`${GALLERY}/${res.id}`);
    } catch {
      notify.error(DESIGN_TEXT.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  function reload() {
    setConflict(false);
    awaitingReload.current = true;
    router.refresh();
  }

  async function back() {
    if (dirty && !(await confirmLeave())) return;
    guard.release();
    router.push(`${GALLERY}?diseno=${design.id}`);
  }

  const status: SaveStatus = saving ? "saving" : dirty ? "dirty" : "saved";
  return {
    status,
    nameError: validateDesignName(name).ok ? null : DESIGN_TEXT.nameInvalid,
    save,
    back,
    dialog: (
      <>
        <LeaveDialog
          open={leaving}
          saving={saving}
          // Si no se pudo guardar, se queda en el editor con el aviso a la vista.
          onSave={() => void save().then(settle)}
          onDiscard={() => settle(true)}
          onStay={() => settle(false)}
        />
        <ConflictDialog open={conflict} onReload={reload} onSaveAsCopy={() => void saveAsCopy()} onClose={() => setConflict(false)} />
      </>
    ),
  };
}
