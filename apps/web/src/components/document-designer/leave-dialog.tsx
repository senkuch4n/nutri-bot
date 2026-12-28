"use client";

// Salir del editor con cambios sin guardar: guardar y salir, seguir editando o salir sin guardar.
import {
  ALERT_PILL,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/primitives/alert-dialog";
import { Button, cn } from "@/components/ui";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";

export function LeaveDialog({ open, saving, onSave, onDiscard, onStay }: {
  open: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  return (
    // Mientras guarda no se cierra: lo que se editara en el medio se perdería al salir.
    <AlertDialog open={open} onOpenChange={(next) => !next && !saving && onStay()}>
      <AlertDialogContent className="max-w-[30rem]">
        <AlertDialogHeader>
          <AlertDialogTitle>{DESIGN_TEXT.unsavedTitle}</AlertDialogTitle>
          <AlertDialogDescription>{DESIGN_TEXT.unsavedDescription}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={onDiscard}
            className={cn(ALERT_PILL, "text-destructive hover:text-destructive md:-ml-4 md:mr-auto")}
          >
            {DESIGN_TEXT.leave}
          </Button>
          <AlertDialogCancel disabled={saving}>{DESIGN_TEXT.stay}</AlertDialogCancel>
          <Button type="button" loading={saving} onClick={onSave} className={ALERT_PILL}>
            {saving ? DESIGN_TEXT.statusSaving : DESIGN_TEXT.saveAndLeave}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
