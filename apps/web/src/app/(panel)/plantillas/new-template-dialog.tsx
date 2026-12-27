"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Modal } from "@/components/modal";
import { Button, cn } from "@/components/ui";
import { NewTemplateForm } from "./new-template-form";

export function NewTemplateDialog({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} className={cn("h-11 rounded-full px-5 lg:max-xl:px-4", className)}>
        <Plus aria-hidden />
        Nueva plantilla
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Nueva plantilla"
        description="Ponele un nombre; las comidas se cargan en el paso siguiente."
      >
        {/* El diálogo va en un portal: no hereda el acento negro de la pantalla. */}
        <div className="ink-accent">
          <NewTemplateForm onCancel={() => setOpen(false)} />
        </div>
      </Modal>
    </>
  );
}
