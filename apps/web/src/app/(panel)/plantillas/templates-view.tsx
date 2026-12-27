"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, LayoutGroup, m } from "motion/react";
import { PLAN_IMPORT_TEXT, PLAN_SHAPE_TEXT, describePlanShape, filterPlans, formatPlanKcal, groupPlans, planKcalUnit, type PlanShape } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { MACROS, PlanSkyline } from "@/components/plan-shape/plan-columns";
import { SearchPill } from "@/components/search-pill";
import { Button, cn } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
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

/** Todas las plantillas en estantes, cada una con su nombre y el dibujo de su día. */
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

/** Los estantes con lo que coincide con la búsqueda. Al filtrar, cada plan va desde donde se lo ve hasta su nuevo lugar. */
export function TemplateShelves({ templates, query, onClear }: { templates: readonly TemplateView[]; query: string; onClear: () => void }) {
  const groups = groupPlans(filterPlans(templates, query));
  const measured = groups.some((group) => group.plans.some(({ shape }) => shape.kcal !== null));
  let order = 0;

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
  return (
    <LayoutGroup id="template-shelves">
      {measured ? <HowToRead /> : null}
      <div className="relative">
        <AnimatePresence initial={false} mode="popLayout">
          {groups.map((group) => (
            <m.section key={group.kind} aria-label={group.title} exit={GONE} className="mt-10 first:mt-0">
              <m.div layout="position" transition={springs.standard} className="flex flex-wrap items-baseline gap-x-3">
                <h2 className="text-title-3 font-medium">{group.title}</h2>
                <p className="text-callout text-muted-foreground">{T.about[group.kind]}</p>
              </m.div>
              <ul className="relative -mx-4 mt-2 grid gap-x-2 gap-y-2 sm:grid-cols-2 min-[1241px]:grid-cols-3 min-[1241px]:gap-x-4">
                <AnimatePresence initial={false} mode="popLayout">
                  {group.plans.map((template) => (
                    <m.li
                      key={template.id}
                      layout="position"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={GONE}
                      transition={{ ...springs.standard, opacity: fades.fast }}
                      // Con fondo (el del panel): al filtrar, un plan pasa por encima de otro y no se mezclan sus textos.
                      className="row-span-2 grid min-w-0 grid-rows-subgrid rounded-[1.375rem] bg-[#f6f5f8] lg:bg-background"
                    >
                      <ShelfTemplate template={template} order={order++} />
                    </m.li>
                  ))}
                </AnimatePresence>
              </ul>
            </m.section>
          ))}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
}

const GONE = { opacity: 0, transition: { duration: 0.1 } };

/** Los tres verdes, dichos una sola vez para toda la lista. */
function HowToRead() {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 text-callout text-muted-foreground">
      <p>{T.howToRead}</p>
      <ul className="flex flex-wrap gap-x-4">
        {MACROS.map(({ key: macro, label, color }) => (
          <li key={macro} className="flex items-center gap-1.5 text-foreground">
            <span aria-hidden className="size-2.5 rounded-full [forced-color-adjust:none]" style={{ background: color }} />
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ShelfTemplate({ template: { id, title, draft, imported, shape }, order }: { template: TemplateView; order: number }) {
  const { kcal, weekly, partial, missing } = shape;
  const meals = shape.days[0]!.meals.length;
  const count = weekly || meals === 0 ? "" : `, ${T.mealCount(meals)}`;
  const notes = [partial ? T.partial : null, imported].filter(Boolean).join(" · ");
  return (
    <Link
      href={`/plantillas/${id}`}
      aria-label={[`${title}${draft ? `, ${PLAN_IMPORT_TEXT.draftChip.toLowerCase()}` : ""}`, imported, describePlanShape(shape)].filter(Boolean).join(". ")}
      className="group/plan press-sm row-span-2 grid grid-rows-subgrid gap-y-1 rounded-[1.375rem] px-4 pb-4 pt-3.5 hover:bg-[oklch(0.48_0.11_var(--brand-hue)/0.055)] pressed:bg-[oklch(0.48_0.11_var(--brand-hue)/0.1)] focus-visible:-outline-offset-2"
    >
      <span className="block min-w-0">
        <span className="block text-balance text-body-lg font-semibold [overflow-wrap:anywhere]">{title}</span>
        {draft ? <span className="block font-medium text-warning">{T.toReview}</span> : null}
        <span className="block text-callout tabular-nums text-muted-foreground">
          {kcal !== null ? (
            <>
              <span className="text-body-lg font-medium text-foreground">{formatPlanKcal(kcal)}</span> {planKcalUnit(shape)}
              {count}
            </>
          ) : missing === "MEALS" ? (
            T.noMeals
          ) : (
            `${T.missing[missing ?? "QUANTITIES"]}${count}`
          )}
        </span>
        {notes ? <span className="block text-callout text-muted-foreground">{notes}</span> : null}
      </span>
      <PlanSkyline shape={shape} order={order} className={kcal === null ? "h-24" : "h-40 lg:h-44"} />
    </Link>
  );
}
