"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import { SegmentedControl } from "@/components/segmented-control";
import { Button, Field, FormError, Input, Select } from "@/components/ui";
import { cn } from "@/lib/utils";
import { applyTemplateAction, createPlanAction, type PlanListState } from "./planes/actions";
import "./ficha.css";

export type PlanTemplates = { id: string; title: string }[] | null;

const initial: PlanListState = { ok: false };

/** "Nuevo plan": abre el formulario ahí mismo, desde cero o con una plantilla. Al crearlo, se abre el plan. */
export function NewPlan({ patientId, templates, className }: { patientId: string; templates: PlanTemplates; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" className={cn("rounded-full bg-black/[0.05] px-4 font-normal hover:bg-black/[0.08] max-md:h-11", className)}>
          <Plus aria-hidden />
          Nuevo plan
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        collisionPadding={16}
        aria-label="Nuevo plan"
        className="ink-accent w-[21rem] max-w-[calc(100vw-2rem)] rounded-[1.625rem] p-5"
      >
        <div className="plan-form">
          <NewPlanForm patientId={patientId} templates={templates} />
        </div>
      </PopoverContent>
    </Popover>
  );
}

function NewPlanForm({ patientId, templates }: { patientId: string; templates: PlanTemplates }) {
  const [createState, createAction, creating] = useActionState(createPlanAction, initial);
  const [applyState, applyAction, applying] = useActionState(applyTemplateAction, initial);
  const [mode, setMode] = useState<"nuevo" | "plantilla">("nuevo");
  return (
    <>
      <p className="mb-3.5 text-title-3">Nuevo plan</p>
      {templates !== null ? (
        <SegmentedControl
          value={mode}
          onValueChange={setMode}
          options={[
            { value: "nuevo", label: "Desde cero" },
            { value: "plantilla", label: "Con plantilla" },
          ]}
          aria-label="Cómo crear el plan"
          fullWidth
          className="mb-4"
        />
      ) : null}
      {templates === null || mode === "nuevo" ? (
        <form action={createAction} className="space-y-4">
          <input type="hidden" name="patientId" value={patientId} />
          <Field label="Título del plan">
            <Input name="title" placeholder="Ej: Plan inicial" minLength={2} maxLength={140} required />
          </Field>
          <Button type="submit" loading={creating} className="w-full rounded-full">
            {creating ? "Creando…" : "Crear plan"}
          </Button>
          <FormError message={createState.error} />
        </form>
      ) : templates.length === 0 ? (
        <p className="text-callout text-muted-foreground">
          Todavía no tenés plantillas. Creá una en{" "}
          <Link href="/plantillas" className="text-foreground underline underline-offset-4">
            Plantillas
          </Link>
          .
        </p>
      ) : (
        <form action={applyAction} className="space-y-4">
          <input type="hidden" name="patientId" value={patientId} />
          <Field label="Plantilla">
            <Select name="templateId" defaultValue={templates[0]?.id}>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </Select>
          </Field>
          <Button type="submit" loading={applying} className="w-full rounded-full">
            {applying ? "Creando…" : "Crear plan"}
          </Button>
          <FormError message={applyState.error} />
        </form>
      )}
    </>
  );
}
