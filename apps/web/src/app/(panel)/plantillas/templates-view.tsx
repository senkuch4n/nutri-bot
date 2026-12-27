"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { PLAN_IMPORT_TEXT, PLAN_SHAPE_TEXT, describePlanShape, filterPlans, formatPlanKcal, groupPlans, planScales, type PlanShape } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { PlanSkyline } from "@/components/plan-shape/plan-columns";
import { SearchPill } from "@/components/search-pill";
import { Button, cn } from "@/components/ui";
import { NewTemplateDialog } from "./new-template-dialog";
import { PlantillasTabs } from "./plantillas-tabs";
import { TEMPLATES_BAND } from "./templates-frame";

const T = PLAN_SHAPE_TEXT;

/** Lo que manda la página por cada plantilla (solo datos planos). */
export interface TemplateView {
  id: string;
  title: string;
  draft: boolean;
  /** HU-020: "Importada de PDF · sin revisar / · revisada", o null si se hizo a mano. */
  imported: string | null;
  /** planSearchText(…) */
  searchText: string;
  shape: PlanShape;
}

/** Todas las plantillas en estantes, cada una dibujada como el horizonte de su día y sobre una misma escala. */
export function TemplatesView({ templates }: { templates: readonly TemplateView[] }) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const searching = query.trim() !== "";
  const drafts = templates.filter((t) => t.draft);
  const some = templates.length > 0;

  return (
    <>
      <BrandSurface className={cn(TEMPLATES_BAND, "flex flex-wrap items-center gap-2.5 p-5 lg:flex-nowrap lg:gap-3 lg:px-6 lg:py-8 lg:max-[1240px]:gap-2 lg:max-[1240px]:pr-5")}>
        <header className="mr-auto min-w-0 flex-1 lg:flex-none">
          <h1 className="text-title-1 font-medium lg:text-large-title lg:font-medium">Plantillas</h1>
          {some ? (
            <div className="flex flex-wrap items-center gap-x-4 text-callout tabular-nums text-foreground/80 lg:min-h-6">
              <p role="status">{T.count(filterPlans(templates, query).length, templates.length)}</p>
              {drafts.length > 0 && !searching ? (
                <Link
                  href={`/plantillas/${drafts[0]!.id}`}
                  className="relative rounded-md font-medium text-foreground underline decoration-input underline-offset-[0.2em] after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] pressed:opacity-60 lg:max-[1240px]:hidden"
                >
                  {T.drafts(drafts.length)}
                </Link>
              ) : null}
            </div>
          ) : null}
        </header>
        <PlantillasTabs
          active="planes"
          className="order-4 mb-0 max-lg:w-full max-lg:[&>ul]:grid lg:order-none lg:shrink-0 [&>ul]:bg-white/50 [&_a]:h-9 lg:max-[1240px]:[&_a]:px-2.5"
        />
        {some ? (
          <SearchPill
            value={query}
            onChange={setQuery}
            label={T.search}
            clearLabel={T.clearSearch}
            inputRef={searchRef}
            className="order-3 w-full lg:order-none lg:w-60 lg:min-w-0 lg:shrink lg:max-[1240px]:w-40 [&_input]:text-ellipsis [&_input]:bg-white/85"
          />
        ) : null}
        <NewTemplateDialog className="shrink-0 lg:max-[1240px]:gap-1.5 lg:max-[1240px]:px-3.5" />
      </BrandSurface>

      <div className="mt-6 animate-fade-in pb-6 lg:mt-8">
        {some ? (
          <TemplateShelves
            templates={templates}
            query={query}
            onClear={() => {
              setQuery("");
              searchRef.current?.focus();
            }}
          />
        ) : (
          <div className="max-w-[38rem] py-2">
            <h2 className="text-title-3 font-medium">Todavía no creaste ninguna plantilla</h2>
            <p className="mt-0.5 text-pretty text-muted-foreground">Armá una vez las comidas de un plan tipo y aplicalo a cualquier paciente.</p>
          </div>
        )}
      </div>
    </>
  );
}

/** Los estantes con lo que coincide con la búsqueda. */
export function TemplateShelves({ templates, query, onClear }: { templates: readonly TemplateView[]; query: string; onClear: () => void }) {
  const groups = groupPlans(filterPlans(templates, query));
  // De todas y no de lo encontrado: al buscar, las columnas no cambian de alto.
  const scales = planScales(templates);

  if (groups.length === 0) {
    return (
      <div className="px-4 py-16 text-center text-muted-foreground">
        <p className="break-words">{T.noMatches(query.trim())}</p>
        <Button variant="secondary" onClick={onClear} className="mt-4 h-11 rounded-full px-5">
          {T.clearSearch}
        </Button>
      </div>
    );
  }
  return groups.map((group) => (
    <section key={group.kind} aria-label={group.title} className="mt-8 first:mt-0">
      <h2 className="text-title-3 font-medium">{group.title}</h2>
      <ul className="-mx-3 mt-1.5 grid grid-cols-2 gap-y-1 sm:grid-cols-3 lg:gap-x-7 lg:gap-y-3 lg:max-[1240px]:gap-x-3">
        {group.plans.map((template) => (
          <li key={template.id} className="min-w-0">
            <ShelfTemplate template={template} scales={scales} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

function ShelfTemplate({ template: { id, title, draft, imported, shape }, scales }: { template: TemplateView; scales: { meal: number; day: number } }) {
  const missing = shape.kcal === null ? T.missing[shape.missing ?? "QUANTITIES"] : null;
  const draftText = draft ? PLAN_IMPORT_TEXT.draftChip : null;
  const small = "block text-callout text-muted-foreground";
  return (
    <Link
      href={`/plantillas/${id}`}
      aria-label={[`${title}${draft ? `, ${PLAN_IMPORT_TEXT.draftChip.toLowerCase()}` : ""}`, imported, describePlanShape(shape)].filter(Boolean).join(". ")}
      className="press-sm flex h-full flex-col rounded-[1.375rem] p-3 hover:bg-[oklch(0.48_0.11_var(--brand-hue)/0.055)] pressed:bg-[oklch(0.48_0.11_var(--brand-hue)/0.1)] focus-visible:-outline-offset-2"
    >
      <PlanSkyline
        shape={shape}
        scales={scales}
        className="h-[6.5rem] shrink-0 [--gap:0.25rem] [--r:0.4375rem] lg:h-[8.5rem] lg:[--gap:0.375rem] lg:[--r:0.75rem] lg:max-[1240px]:[--gap:0.25rem]"
      />
      {shape.kcal === null ? null : (
        <span className="mt-3.5 block text-title-1 font-medium tracking-[-0.03em] tabular-nums">
          {formatPlanKcal(shape.kcal)}
          <span className="text-callout font-normal text-muted-foreground"> kcal</span>
        </span>
      )}
      <span className={cn("block text-balance [overflow-wrap:anywhere]", shape.kcal === null ? "mt-3.5" : "mt-1.5")}>{title}</span>
      {missing || draftText ? <span className={small}>{draftText && missing ? `${draftText}, ${missing.toLowerCase()}` : (draftText ?? missing)}</span> : null}
      {shape.partial ? <span className={small}>{T.partial}</span> : null}
      {imported ? <span className={small}>{imported}</span> : null}
    </Link>
  );
}
