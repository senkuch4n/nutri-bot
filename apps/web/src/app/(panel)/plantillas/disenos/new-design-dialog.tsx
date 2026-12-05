"use client";

// HU-032a-2 (SDD 8.1 1c, frame 7:924): "Nuevo diseño": nombre + empezar "En blanco" / "Copia de Clásico".
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { DESIGN_TEXT, validateDesignName } from "@nutri-bot/core/document-design";
import { Modal } from "@/components/modal";
import { Label } from "@/components/primitives/label";
import { RadioGroup, RadioGroupItem } from "@/components/primitives/radio-group";
import { Button, Field, FormError, Input } from "@/components/ui";
import { createDocumentDesignAction } from "./actions";

export function NewDesignDialog({ variant = "primary", className }: { variant?: "primary" | "secondary"; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)} className={className}>
        <Plus aria-hidden />
        {DESIGN_TEXT.newDesign}
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={DESIGN_TEXT.newDesign}>
        {open ? <NewDesignForm onCancel={() => setOpen(false)} /> : null}
      </Modal>
    </>
  );
}

function NewDesignForm({ onCancel }: { onCancel: () => void }) {
  const id = useId();
  const router = useRouter();
  const [name, setName] = useState("");
  const [start, setStart] = useState<"blank" | "classic">("blank");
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
          const res = await createDocumentDesignAction({ name: valid.name, start });
          if (!res.ok) {
            if (res.error === DESIGN_TEXT.nameInvalid) setNameError(res.error);
            else setError(res.error);
            return;
          }
          router.push(`/plantillas/disenos/${res.id}`);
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
          placeholder="Por ejemplo: Plan verde…"
          aria-invalid={nameError ? true : undefined}
        />
      </Field>
      <fieldset>
        <legend className="mb-2 text-subheadline font-medium">Empezar</legend>
        <RadioGroup value={start} onValueChange={(v) => setStart(v as "blank" | "classic")} className="gap-3">
          {(
            [
              ["blank", "En blanco", "Hoja A4 vacía: agregás los bloques que quieras."],
              ["classic", "Copia de Clásico", "Arranca igual al PDF de siempre y lo cambiás."],
            ] as const
          ).map(([value, label, hint]) => (
            <div key={value} className="flex items-start gap-3">
              <RadioGroupItem id={`${id}-${value}`} value={value} className="mt-0.5" />
              <Label htmlFor={`${id}-${value}`} className="grid gap-0.5">
                <span className="text-callout font-medium">{label}</span>
                <span className="text-footnote font-normal text-muted-foreground">{hint}</span>
              </Label>
            </div>
          ))}
        </RadioGroup>
      </fieldset>
      <FormError message={error} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancelar
        </Button>
        <Button type="submit" loading={pending}>
          Crear
        </Button>
      </div>
    </form>
  );
}
