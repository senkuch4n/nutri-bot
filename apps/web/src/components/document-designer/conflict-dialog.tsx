"use client";

// HU-032a-2 (SDD 8.1 3b, frame 10:2399): el diseño cambió en otra sesión. "Recargar" trae lo del
// servidor (se pierden los cambios); "Guardar como copia" los guarda en un diseño nuevo.
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/primitives/alert-dialog";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";

export function ConflictDialog({
  open,
  onReload,
  onSaveAsCopy,
  onClose,
}: {
  open: boolean;
  onReload: () => void;
  onSaveAsCopy: () => void;
  onClose: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>No pudimos guardar</AlertDialogTitle>
          <AlertDialogDescription>{DESIGN_TEXT.conflict}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onReload}>{DESIGN_TEXT.reload}</AlertDialogCancel>
          <AlertDialogAction onClick={onSaveAsCopy}>{DESIGN_TEXT.saveAsCopy}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
