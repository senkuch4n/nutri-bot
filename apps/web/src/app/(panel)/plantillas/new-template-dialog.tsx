"use client";

import { useState, type MouseEvent } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/primitives/dialog";
import { Button, cn } from "@/components/ui";
import { NewTemplateForm } from "./new-template-form";
import "./templates.css";

/** El botón que abre el diálogo para ponerle nombre a un menú nuevo. */
export function NewTemplateDialog({ label = "Nuevo menú", primary = false }: { label?: string; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  function openDialog(event: MouseEvent<HTMLButtonElement>) {
    // Safari no enfoca un botón al tocarlo: sin esto, al cerrar no hay a dónde devolver el foco.
    event.currentTarget.focus({ preventScroll: true });
    setOpen(true);
  }
  return (
    <>
      <Button variant={primary ? "primary" : "secondary"} onClick={openDialog} className={cn("h-11 shrink-0 rounded-full px-4 lg:h-9")}>
        {label}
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
