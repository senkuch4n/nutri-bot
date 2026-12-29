import Link from "next/link";
import { Archive, CircleCheck, ClipboardList, PencilLine, type LucideIcon } from "lucide-react";
import { formatPlanKcal } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { MacrosLine } from "@/components/template-editor/macros-line";
import { EmptyState } from "@/components/ui";
import { cn } from "@/lib/utils";
import { NewPlan, type PlanTemplates } from "./new-plan";
import type { PlanGlance } from "./plan-glance";
import { PlanColumns, PlanRowItem } from "./plan-row";

export interface PlanRow {
  id: string;
  title: string;
  status: "DRAFT" | "ACTIVE" | "ARCHIVED";
  /** "actualizado hoy" */
  updatedLabel: string;
  /** "Indicado en la consulta del dd/MM" (primera consulta que lo indicó, HU-003); null si ninguna. */
  consultationLabel: string | null;
  notes: string | null;
  /** Lo que se come; null si no se pudo leer. */
  glance: PlanGlance | null;
}

// HU-017c-2 (solo visual): estado con ícono + texto; el color no es el único indicador.
const statusMeta: Record<PlanRow["status"], { label: string; icon: LucideIcon; className: string }> = {
  ACTIVE: { label: "Activo", icon: CircleCheck, className: "text-success" },
  DRAFT: { label: "Borrador", icon: PencilLine, className: "text-muted-foreground" },
  ARCHIVED: { label: "Archivado", icon: Archive, className: "text-muted-foreground" },
};

function PlanStatus({ status }: { status: PlanRow["status"] }) {
  const { label, icon: Icon, className } = statusMeta[status];
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap text-foreground">
      <Icon className={cn("size-3.5 shrink-0", className)} strokeWidth={2} aria-hidden />
      {label}
    </span>
  );
}

/** Los planes del paciente: el que está usando (o el borrador en el que se trabaja) se lee entero en la nube; el resto, en la lista, se despliega. */
export function PlansSection({
  patientId,
  plans,
  mainId,
  templates,
}: {
  patientId: string;
  plans: PlanRow[];
  /** El que va en la nube. */
  mainId: string | null;
  templates: PlanTemplates;
}) {
  const current = plans.find((plan) => plan.id === mainId);
  const others = plans.filter((plan) => plan !== current || !plan.glance);
  return (
    <section aria-labelledby="planes-titulo">
      <h2 id="planes-titulo" className="sr-only">
        Planes nutricionales
      </h2>
      {plans.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Este paciente todavía no tiene planes"
          description={templates ? "Creá el primero desde cero o a partir de una plantilla." : "Creá el primero desde cero."}
          action={<NewPlan patientId={patientId} templates={templates} />}
        />
      ) : (
        <div className="space-y-5">
          {/* Desde 640 px está en la fila de las pestañas. */}
          <NewPlan patientId={patientId} templates={templates} className="w-full sm:hidden" />
          {current?.glance ? (
            <PlanCard href={`/pacientes/${patientId}/planes/${current.id}`} plan={current} glance={current.glance} />
          ) : null}
          {others.length > 0 ? (
            <ul aria-label="Otros planes" className="space-y-1">
              {others.map((plan) => (
                <PlanRowItem
                  key={plan.id}
                  href={`/pacientes/${patientId}/planes/${plan.id}`}
                  title={plan.title}
                  notes={plan.notes}
                  glance={plan.glance}
                  meta={
                    <>
                      <span className="flex flex-wrap items-center gap-x-1.5">
                        <PlanStatus status={plan.status} />
                        <span aria-hidden>·</span>
                        <span>{plan.updatedLabel}</span>
                      </span>
                      {plan.consultationLabel ? <span className="block">{plan.consultationLabel}</span> : null}
                    </>
                  }
                />
              ))}
            </ul>
          ) : null}
        </div>
      )}
    </section>
  );
}

/** El plan de un vistazo. Toda la nube lo abre; el enlace es el título, así el lector de pantalla no lee el menú entero como nombre. */
function PlanCard({ href, plan, glance }: { href: string; plan: PlanRow; glance: PlanGlance }) {
  return (
    <div className="press-sm relative rounded-[1.75rem]">
      <BrandSurface className="rounded-[1.75rem] px-5 pb-6 pt-6 sm:px-8 sm:pb-8 sm:pt-8">
        <div className="grid items-start gap-x-10 gap-y-5 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <h3 className="text-balance text-title-1 font-semibold md:text-large-title md:font-semibold">
              <Link
                href={href}
                className="after:absolute after:inset-0 after:z-10 after:rounded-[1.75rem] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-ring"
              >
                {plan.title}
              </Link>
            </h3>
            {plan.notes ? <p className="mt-2 line-clamp-3 max-w-[28rem] whitespace-pre-line text-pretty text-body text-foreground/80">{plan.notes}</p> : null}
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-callout text-foreground/75">
              <span className="inline-flex h-8 items-center rounded-full bg-white/75 px-3.5 font-medium text-foreground">{statusMeta[plan.status].label}</span>
              <span>{plan.updatedLabel}</span>
            </p>
            {plan.consultationLabel ? <p className="mt-2 text-callout text-foreground/75">{plan.consultationLabel}</p> : null}
          </div>
          {glance.kcal !== null ? (
            <div className="md:text-right">
              <p className="text-[3.5rem] font-semibold leading-none tracking-[-0.045em] tabular-nums md:text-[4rem]">{formatPlanKcal(glance.kcal)}</p>
              <p className="mt-2 text-callout text-foreground/75">{glance.unit}</p>
              {glance.macros ? <MacrosLine of={{ macros: glance.macros }} className="mt-1 md:justify-end [&]:text-foreground/75" /> : null}
            </div>
          ) : null}
        </div>
        <PlanColumns columns={glance.columns} className="mt-7 sm:mt-10" />
      </BrandSurface>
    </div>
  );
}
