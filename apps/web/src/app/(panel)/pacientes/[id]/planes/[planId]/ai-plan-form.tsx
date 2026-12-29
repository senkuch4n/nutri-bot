"use client";

import { useActionState } from "react";
import { Sparkles } from "lucide-react";
import { Button, FormError, Input, filledInputClass } from "@/components/ui";
import { generateAiPlanAction, type AiPlanState } from "./ai-actions";

const initial: AiPlanState = { ok: false };

export function AiPlanForm({ planId, patientId }: { planId: string; patientId: string }) {
  const [state, action, pending] = useActionState(generateAiPlanAction, initial);

  return (
    <form action={action}>
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="patientId" value={patientId} />
      <p className="mt-1 max-w-[42rem] text-pretty text-callout text-muted-foreground">
        Usa la ficha clínica y la base de alimentos para armar un borrador. Revisalo y ajustalo antes de enviarlo al paciente.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Input
          name="instructions"
          aria-label="Instrucciones adicionales (opcional)"
          placeholder='Opcional: "alto en proteína", "sin lácteos"…'
          className={`${filledInputClass} min-w-0 flex-[1_1_18rem]`}
        />
        <Button type="submit" size="lg" loading={pending} className="h-[3.25rem] rounded-2xl max-sm:w-full">
          {pending ? null : <Sparkles aria-hidden />}
          {pending ? "Generando…" : "Generar propuesta con IA"}
        </Button>
      </div>
      <FormError message={state.error} />
    </form>
  );
}
