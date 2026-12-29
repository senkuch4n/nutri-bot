"use client";

import { useState, type MouseEvent } from "react";
import { Plus } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/primitives/dialog";
import { Button, cn } from "@/components/ui";
import { NewTemplateForm } from "./new-template-form";
import "./templates.css";

/** El botón que abre el diálogo para ponerle nombre a un menú nuevo. `compact`: solo el signo más, con el nombre para quien no lo ve. */
export function NewTemplateDialog({ label = "Nuevo menú", primary = false, compact = false }: { label?: string; primary?: boolean; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  function openDialog(event: MouseEvent<HTMLButtonElement>) {
    // Safari no enfoca un botón al tocarlo: sin esto, al cerrar no hay a dónde devolver el foco.
    event.currentTarget.focus({ preventScroll: true });
    setOpen(true);
  }
  return (
    <>
      <Button
        variant={primary || compact ? "primary" : "secondary"}
        size={compact ? "icon" : undefined}
        onClick={openDialog}
        aria-label={compact ? label : undefined}
        title={compact ? label : undefined}
        className={cn("shrink-0 rounded-full", compact ? "size-11 lg:size-9" : "h-11 px-4 lg:h-9")}
      >
        {compact ? <Plus aria-hidden /> : label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        {/* Va en un portal: no hereda el acento negro de la pantalla. */}
        <DialogContent className="new-menu-dialog ink-accent">
          <DialogHeader>
            <DialogTitle>Nuevo menú</DialogTitle>
            <DialogDescription>Ponele un nombre; las comidas se cargan en el paso siguiente.</DialogDescription>
          </DialogHeader>
          <NewTemplateForm onCancel={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
