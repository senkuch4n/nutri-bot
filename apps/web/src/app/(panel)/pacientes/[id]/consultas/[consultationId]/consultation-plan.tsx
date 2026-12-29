"use client";

import { startTransition, useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, LoaderCircle, Plus, Unlink } from "lucide-react";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/primitives/dropdown-menu";
import { Button, FormError, cn } from "@/components/ui";
import { UNDO_TEXT } from "@/lib/deferred-delete";
import { notify, useActionToast } from "@/lib/notify";
import type { ActionState } from "../../clinical-actions";
import {
  clearConsultationPlanAction,
  createPlanForConsultationAction,
  setConsultationPlanAction,
} from "../../consultation-actions";
import { ConsultationBlock, QUIET_PILL } from "./consultation-block";

type PlanStatus = "DRAFT" | "ACTIVE" | "ARCHIVED";

// Mismos textos que plans-section.tsx.
const statusLabel = { DRAFT: "Borrador", ACTIVE: "Activo", ARCHIVED: "Archivado" } as const;

export interface PlanOption {
  id: string;
  title: string;
  status: PlanStatus;
}

const initial: ActionState = { ok: false };

/** Plan indicado en la consulta (D8): un puntero a un plan del paciente. Indicar o quitar no toca el plan. */
export function ConsultationPlan({
  patientId,
  consultationId,
  plan,
  options,
}: {
  patientId: string;
  consultationId: string;
  plan: PlanOption | null;
  /** Planes del paciente ya ordenados: activos, borradores, archivados; cada grupo por creación desc. */
  options: PlanOption[];
}) {
  // R6 (017c-4): mientras se quita el plan, la tarjeta lo dice y el ítem del menú queda deshabilitado.
  const [clearing, startClear] = useTransition();
  const [creating, startCreate] = useTransition();
  const [state, action, setting] = useActionState(setConsultationPlanAction, initial);
  useActionToast(state, { success: "Plan indicado en la consulta" });

  const [choosing, setChoosing] = useState(false);

  function planData(planId: string) {
    const data = new FormData();
    data.set("patientId", patientId);
    data.set("consultationId", consultationId);
    data.set("planId", planId);
    return data;
  }

  function choose(planId: string) {
    startTransition(() => action(planData(planId)));
  }

  function removePlan(planId: string) {
    startClear(async () => {
      const res = await clearConsultationPlanAction(patientId, consultationId);
      if (!res.ok) {
        notify.error(res.error);
        return;
      }
      notify.undo(UNDO_TEXT.plan.removed, async () => {
        const undone = await setConsultationPlanAction({ ok: false }, planData(planId)).catch(() => ({ ok: false }));
        if (undone.ok) notify.saved(UNDO_TEXT.plan.undone);
        else notify.error(UNDO_TEXT.undoError);
      });
    });
  }

  if (plan) {
    return (
      <ConsultationBlock title="Plan indicado">
        <div className={cn("flex items-center rounded-[1.5rem] bg-secondary/60 pr-2 transition-opacity", clearing && "opacity-60")}>
          <Link
            href={`/pacientes/${patientId}/planes/${plan.id}`}
            aria-label={`Ver plan ${plan.title}`}
            className="press-sm flex min-w-0 flex-1 items-center gap-2 rounded-[1.5rem] py-4 pl-5 pr-2 transition-colors duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <span className="min-w-0 flex-1">
              <span className="block break-words text-headline">{plan.title}</span>
              <span className="mt-0.5 block text-callout text-muted-foreground">{statusLabel[plan.status]}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-tertiary" strokeWidth={2} aria-hidden />
          </Link>
          <MoreActionsMenu
            label="Más opciones del plan"
            actions={[
              {
                key: "quitar",
                label: "Quitar plan de esta consulta",
                icon: <Unlink />,
                // Sin confirmación: es reversible (HU §4.3). "Deshacer" vuelve a indicar el mismo plan.
                onSelect: () => removePlan(plan.id),
                disabledReason: clearing ? "Quitando el plan…" : undefined,
              },
            ]}
          />
        </div>
        <p aria-live="polite" className="mt-2 flex items-center gap-1.5 text-footnote text-muted-foreground empty:mt-0">
          {clearing ? (
            <>
              <LoaderCircle className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
              Quitando el plan de la consulta…
            </>
          ) : null}
        </p>
      </ConsultationBlock>
    );
  }

  return (
    <ConsultationBlock title="Plan indicado" description={options.length === 0 ? "El paciente todavía no tiene planes." : undefined}>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="rounded-full px-4 max-md:h-11"
          loading={creating}
          disabled={setting}
          onClick={() =>
            startCreate(async () => {
              await createPlanForConsultationAction(patientId, consultationId);
            })
          }
        >
          {creating ? null : <Plus aria-hidden />}
          {creating ? "Creando…" : "Crear plan"}
        </Button>
        {options.length > 0 ? (
          <DropdownMenu open={choosing} onOpenChange={setChoosing}>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" className={QUIET_PILL} loading={setting} disabled={creating}>
                {setting ? "Indicando…" : "Usar uno existente"}
                {setting ? null : <ChevronDown aria-hidden strokeWidth={2} className="!size-3.5 opacity-60" />}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 w-72 max-w-[calc(100vw-2rem)] overflow-y-auto">
              {options.map((p) => (
                <DropdownMenuItem key={p.id} onSelect={() => choose(p.id)}>
                  <span className="min-w-0 flex-1 break-words">{p.title}</span>
                  <span className="shrink-0 text-muted-foreground">{statusLabel[p.status]}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <FormError message={state.error} />
    </ConsultationBlock>
  );
}
