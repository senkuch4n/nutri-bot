"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Files } from "lucide-react";
import {
  PLAN_IMPORT_TEXT, PLAN_SHAPE_TEXT, describePlanShape, filterPlans, formatPlanKcal, groupPlans, lastEditedPlan, planScale,
  type PlanShape,
} from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { ShelfPiles } from "@/components/plan-shape/plan-piles";
import { PlanSurface } from "@/components/plan-shape/plan-surface";
import { SearchPill } from "@/components/search-pill";
import { useOverflowEdges } from "@/components/shell/use-overflow-edges";
import { Badge, Button, ButtonLink, EmptyState, cn } from "@/components/ui";
import { NewTemplateDialog } from "./new-template-dialog";
import { PlantillasTabs } from "./plantillas-tabs";

const T = PLAN_SHAPE_TEXT;

/** Lo que manda la página por cada plantilla (solo datos planos). */
export interface TemplateView {
  id: string;
  title: string;
  draft: boolean;
  /** HU-020: "Importada de PDF · sin revisar / · revisada", o null si se hizo a mano. */
  imported: string | null;
  updatedAt: Date;
  /** planSearchText(…) */
  searchText: string;
  shape: PlanShape;
}

/**
 * A la izquierda, quieta, la última plantilla que se editó; a la derecha todas, en estantes y sobre una misma escala. Desde lg
 * scrollean los estantes y la superficie queda a la vista; en el celular va arriba.
 */
export function TemplatesView({ templates }: { templates: readonly TemplateView[] }) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useOverflowEdges(listRef);

  const searching = query.trim() !== "";
  const drafts = templates.filter((t) => t.draft);
  const last = lastEditedPlan(templates);

  return (
    <>
      <header className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2.5 lg:h-11 lg:flex-nowrap lg:max-xl:gap-x-2">
        <h1 className="mr-auto text-title-1 font-medium lg:mr-0">Plantillas</h1>
        <PlantillasTabs active="planes" className="order-4 mb-0 max-lg:w-full max-lg:[&>ul]:grid lg:order-none lg:shrink-0 lg:max-xl:[&_a]:px-3" />
        {last ? (
          <>
            <div className="order-5 flex min-h-9 w-full items-center justify-between gap-5 whitespace-nowrap text-callout tabular-nums lg:order-none lg:w-auto xl:ml-1 xl:mr-auto">
              {/* Desde lg comparten renglón: primero entra el link y con más ancho la cuenta, que igual se anuncia. */}
              <p role="status" className="text-muted-foreground lg:max-[1399px]:sr-only">
                {T.count(filterPlans(templates, query).length, templates.length)}
              </p>
              {drafts.length > 0 && !searching ? (
                <Link
                  href={`/plantillas/${drafts[0]!.id}`}
                  className="relative rounded-md font-medium text-[var(--brand)] after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] pressed:opacity-60 more-contrast:underline lg:max-xl:hidden"
                >
                  {T.drafts(drafts.length)}
                </Link>
              ) : null}
            </div>
            <SearchPill
              value={query}
              onChange={setQuery}
              label={T.search}
              clearLabel={T.clearSearch}
              inputRef={searchRef}
              className="order-3 w-full lg:order-none lg:ml-auto lg:w-56 lg:min-w-0 lg:shrink [&_input]:text-ellipsis"
            />
          </>
        ) : null}
        <NewTemplateDialog className={cn("shrink-0", !last && "lg:ml-auto")} />
      </header>

      {last ? (
        <div className="lg:grid lg:min-h-0 lg:flex-1 lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-8 xl:grid-cols-[25rem_minmax(0,1fr)] xl:gap-x-11">
          <PlanSurface
            tag={T.lastEdited}
            title={last.title}
            shape={last.shape}
            className="mb-6 h-[26rem] lg:mb-0 lg:h-auto"
            action={
              <ButtonLink href={`/plantillas/${last.id}`} aria-label={`${T.open}: ${last.title}`} className="h-11 shrink-0 rounded-full px-5">
                {T.open}
              </ButtonLink>
            }
          />
          {/* Los márgenes negativos dejan lugar al fondo de la plantilla apuntada y llevan el scroll hasta el borde. */}
          <div
            ref={listRef}
            className={cn(
              "min-w-0 [container-type:inline-size] lg:-ml-3 lg:-mr-10 lg:overflow-y-auto lg:overscroll-contain lg:pb-8 lg:pl-3 lg:pr-10",
              "lg:data-[more-below]:[mask-image:linear-gradient(to_top,transparent,black_3rem)]",
            )}
          >
            <div>
              <TemplateShelves
                templates={templates}
                currentId={last.id}
                query={query}
                onClear={() => {
                  setQuery("");
                  searchRef.current?.focus();
                }}
              />
            </div>
          </div>
        </div>
      ) : (
        <BrandSurface className="rounded-[1.75rem]">
          <EmptyState
            icon={Files}
            title="Todavía no creaste ninguna plantilla"
            description="Armá una vez las comidas de un plan tipo y aplicalo a cualquier paciente."
          />
        </BrandSurface>
      )}
    </>
  );
}

/** Los estantes con lo que coincide con la búsqueda. */
export function TemplateShelves({
  templates,
  currentId,
  query,
  onClear,
}: {
  templates: readonly TemplateView[];
  /** La que está en la superficie. */
  currentId: string;
  query: string;
  onClear: () => void;
}) {
  const groups = groupPlans(filterPlans(templates, query));
  // De todas y no de lo encontrado: al buscar, las pilas no cambian de alto.
  const max = planScale(templates);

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
    <section key={group.kind} aria-label={group.title} className="mt-5 first:mt-0">
      <h2 className="text-title-3 font-medium">{group.title}</h2>
      <ul className="-mx-3 mt-1.5 grid gap-1 lg:grid-cols-2 lg:[@container_(min-width:36rem)]:grid-cols-3">
        {group.plans.map((template) => (
          <li key={template.id} className="min-w-0">
            <ShelfTemplate template={template} max={max} current={template.id === currentId} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

function ShelfTemplate({ template, max, current }: { template: TemplateView; max: number; current: boolean }) {
  const { id, title, draft, imported, shape } = template;
  const small = "block text-callout text-muted-foreground";
  return (
    <Link
      href={`/plantillas/${id}`}
      aria-current={current || undefined}
      aria-label={[`${title}${draft ? `, ${PLAN_IMPORT_TEXT.draftChip.toLowerCase()}` : ""}`, imported, describePlanShape(shape)].filter(Boolean).join(". ")}
      className={cn(
        "press-sm grid h-full grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-x-3 rounded-2xl px-3 py-2.5 lg:items-end lg:max-xl:gap-x-2",
        "hover:bg-[oklch(0.48_0.11_var(--brand-hue)/0.055)] pressed:bg-[oklch(0.48_0.11_var(--brand-hue)/0.1)] focus-visible:-outline-offset-2",
        current && "bg-[oklch(0.48_0.11_var(--brand-hue)/0.055)] more-contrast:shadow-[inset_0_0_0_1px_hsl(var(--input))]",
      )}
    >
      <ShelfPiles shape={shape} max={max} className="h-[4.5rem] lg:h-[5.75rem]" />
      <span className="min-w-0">
        {draft ? <span className="mb-1 block"><Badge tone="warning">{PLAN_IMPORT_TEXT.draftChip}</Badge></span> : null}
        {shape.kcal === null ? null : (
          <span className="block text-2xl font-medium tabular-nums lg:text-[1.75rem] lg:leading-[2.125rem] lg:tracking-[-0.03em]">
            {formatPlanKcal(shape.kcal)}
          </span>
        )}
        <span className="block text-balance break-words font-medium leading-5 hyphens-auto [hyphenate-limit-chars:12_4_4]">{title}</span>
        {shape.kcal === null ? <span className={small}>{T.missing[shape.missing ?? "QUANTITIES"]}</span> : null}
        {shape.partial ? <span className={small}>{T.partial}</span> : null}
        {imported ? <span className={small}>{imported}</span> : null}
      </span>
    </Link>
  );
}
