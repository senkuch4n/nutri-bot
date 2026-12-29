"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, m } from "motion/react";
import { Plus } from "lucide-react";
import { DESIGN_TEXT, validateDesignName } from "@nutri-bot/core/document-design";
import { FreeStaticPage } from "@/components/free-designer/free-page";
import { MorphModal } from "@/components/morph-modal";
import { RadioGroup, RadioGroupItem } from "@/components/primitives/radio-group";
import { useOpenHeight } from "@/components/template-editor/use-open-height";
import { SegmentedControl } from "@/components/segmented-control";
import { Button, Field, FormError, Input, cn } from "@/components/ui";
import { FREE_COVER } from "@/lib/free-design/cover";
import { createDocumentDesignAction } from "./actions";
import { DesignSheet } from "./design-sheet";

const focusName = (content: HTMLElement) => content.querySelector<HTMLInputElement>("input[name=name]")?.focus({ preventScroll: true });

/** El «+» de la lista: nombre y para qué es: una ficha que se arma a mano o el diseño de los planes. `classic`: la hoja del diseño de Numa, para verla antes de elegir. */
export function NewDesignDialog({ classic, className }: { classic: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  return (
    <>
      <Button
        ref={setButton}
        size="icon"
        aria-label={DESIGN_TEXT.newDesign}
        title={DESIGN_TEXT.newDesign}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          // Safari no enfoca un botón al tocarlo: sin esto, al cerrar no hay a dónde devolver el foco.
          button?.focus({ preventScroll: true });
          setOpen(true);
        }}
        className={cn("size-11 shrink-0 rounded-full lg:size-9", className)}
      >
        <Plus aria-hidden />
      </Button>
      <MorphModal open={open} onClose={() => setOpen(false)} origin={button} title={DESIGN_TEXT.newDesign} onOpenAutoFocus={focusName} className="w-[min(100%,32rem)] [--tall:36.5rem]">
        <NewDesignForm classic={classic} />
      </MorphModal>
    </>
  );
}

const PLAN_START = [
  { value: "classic", label: "Copia del de Numa" },
  { value: "blank", label: "En blanco" },
] as const;

function NewDesignForm({ classic }: { classic: ReactNode }) {
  const id = useId();
  const { shut, open, transition } = useOpenHeight();
  const router = useRouter();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"free" | "plan">("free");
  const [plan, setPlan] = useState<"classic" | "blank">("classic");
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      className="flex min-h-0 flex-1 flex-col pt-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const valid = validateDesignName(name);
        setNameError(valid.ok ? null : DESIGN_TEXT.nameInvalid);
        setError(null);
        if (!valid.ok) return;
        startTransition(async () => {
          const res = await createDocumentDesignAction({ name: valid.name, start: kind === "free" ? "free" : plan });
          if (res.ok) router.push(`/plantillas/disenos/${res.id}`);
          else if (res.error === DESIGN_TEXT.nameInvalid) setNameError(res.error);
          else setError(res.error);
        });
      }}
    >
      <div className="-mx-1 min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-1 pb-1">
        <Field label="Nombre" error={nameError ?? undefined}>
          <Input name="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="off" placeholder={kind === "free" ? "Por ejemplo: Receta de rollitos…" : "Por ejemplo: Plan verde…"} aria-invalid={nameError ? true : undefined} />
        </Field>
        <div>
          <p id={`${id}-kind`} className="mb-1.5 text-subheadline font-medium">¿Para qué es?</p>
          <RadioGroup aria-labelledby={`${id}-kind`} value={kind} onValueChange={(value) => setKind(value as typeof kind)} className="grid-cols-2 gap-3">
            {(
              [
                ["free", "Fichas y folletos", "Lo armás a mano: recetas, guías, lo que quieras.", <FreeStaticPage key="free" page={FREE_COVER} />],
                ["plan", "Planes de pacientes", "Se completa solo con las comidas de cada uno.", plan === "classic" ? classic : null],
              ] as const
            ).map(([value, label, hint, sheet]) => (
              <label
                key={value}
                htmlFor={`${id}-${value}`}
                className="group/start flex cursor-default flex-col overflow-hidden rounded-2xl bg-muted ring-1 ring-inset ring-transparent transition-shadow duration-200 hover:ring-border has-[[data-state=checked]]:ring-2 has-[[data-state=checked]]:ring-foreground"
              >
                <span aria-hidden className="block h-48 overflow-hidden px-8 pt-6 [-webkit-mask-image:linear-gradient(#000_70%,transparent)] [mask-image:linear-gradient(#000_70%,transparent)]">
                  <DesignSheet className="rounded-md shadow-card">{sheet}</DesignSheet>
                </span>
                <span className="flex items-start gap-2.5 p-4 pt-3">
                  <RadioGroupItem id={`${id}-${value}`} value={value} aria-describedby={`${id}-${value}-hint`} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block text-body font-medium">{label}</span>
                    <span id={`${id}-${value}-hint`} className="block text-pretty text-subheadline text-muted-foreground">{hint}</span>
                  </span>
                </span>
              </label>
            ))}
          </RadioGroup>
        </div>
        <AnimatePresence initial={false}>
          {kind === "plan" ? (
          <m.div initial={shut} animate={open} exit={shut} transition={transition}>
          <div className="flex items-center justify-between gap-4 pb-1">
            <span className="text-callout">Empezar con</span>
            <SegmentedControl aria-label="Empezar con" value={plan} onValueChange={setPlan} options={PLAN_START} />
          </div>
          </m.div>
          ) : null}
        </AnimatePresence>
        <FormError message={error} />
      </div>
      <div className="flex shrink-0 justify-end pt-3">
        <Button type="submit" loading={pending} className="rounded-full px-4 max-md:h-11">{pending ? "Creando…" : "Crear diseño"}</Button>
      </div>
    </form>
  );
}
