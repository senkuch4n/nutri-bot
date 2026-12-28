"use client";

import { useId, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { PLAN_IMPORT_TEXT, PLAN_SECTION_LIMITS, PLAN_SECTION_TEXT } from "@nutri-bot/core";
import {
  addPlanSectionAction,
  deletePlanSectionAction,
  movePlanSectionAction,
  updatePlanSectionAction,
} from "@/app/(panel)/plan-section-actions";
import { useConfirm } from "@/components/confirm";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { Button, Card, EmptyState } from "@/components/ui";
import { notify } from "@/lib/notify";
import { useTrackSave } from "@/lib/track-save";
import { cn } from "@/lib/utils";
import { SectionDialog } from "./section-dialog";
import type { PlanSectionView } from "./types";

/** Cuerpos más largos que esto se muestran plegados (line-clamp-4) con "Ver completo". */
const LONG_BODY = 280;
const QUIET = "-ml-2.5 rounded-full px-2.5 text-muted-foreground hover:text-foreground max-md:h-11";

/**
 * HU-020 (D9, SDD 7.4): "Textos del plan" de una plantilla o de un plan (recomendaciones, consumo
 * diario, reemplazos…). Se copian al aplicar la plantilla y la paciente los ve en el portal y el PDF.
 */
export function PlanSectionsEditor({
  kind,
  ownerId,
  sections,
  variant = "card",
}: {
  kind: "template" | "plan";
  ownerId: string;
  sections: PlanSectionView[];
  /** "plain": sin tarjeta ni encabezado y enteros, como se leen en el menú (plantillas/menu-reader.tsx). */
  variant?: "card" | "plain";
}) {
  const confirm = useConfirm();
  // `origin`: el botón «Agregar texto» desde el que crece el diálogo (al editar desde el menú, null: centrado).
  const [sheet, setSheet] = useState<{ open: boolean; section: PlanSectionView | null; origin: HTMLElement | null }>({
    open: false,
    section: null,
    origin: null,
  });
  const [, startTransition] = useTransition();
  const track = useTrackSave();
  const atLimit = sections.length >= PLAN_SECTION_LIMITS.maxPerOwner;
  const limitId = useId();

  const openNew = (e: React.MouseEvent<HTMLButtonElement>) => setSheet({ open: true, section: null, origin: e.currentTarget });

  function save(input: { title: string; body: string }) {
    const editing = sheet.section;
    return track(editing
      ? updatePlanSectionAction({ kind, ownerId, sectionId: editing.id, ...input })
      : addPlanSectionAction({ kind, ownerId, ...input }));
  }

  function run(fn: () => Promise<{ ok: boolean; error?: string }>) {
    startTransition(async () => {
      const r = await track(fn());
      if (!r.ok) notify.error(r.error);
    });
  }

  async function remove(section: PlanSectionView) {
    const ok = await confirm({
      title: PLAN_SECTION_TEXT.deleteConfirm(section.title),
      description: "Se borra solo este texto.",
      confirmLabel: PLAN_SECTION_TEXT.delete,
    });
    if (ok) run(() => deletePlanSectionAction({ kind, ownerId, sectionId: section.id }));
  }

  const plain = variant === "plain";
  const addButton = (
    <Button type="button" variant={plain ? "ghost" : "secondary"} className={plain ? QUIET : undefined} onClick={openNew} disabled={atLimit} aria-describedby={atLimit ? limitId : undefined}>
      <Plus aria-hidden />
      {PLAN_SECTION_TEXT.add}
    </Button>
  );

  const limit = atLimit ? (
    <p id={limitId} className={plain ? "mt-3 text-footnote text-muted-foreground" : "mb-3 text-footnote text-muted-foreground"}>
      {PLAN_SECTION_TEXT.errors.tooMany}
    </p>
  ) : null;
  const list = (
    <ul className={plain ? undefined : "space-y-3"}>
      {sections.map((section, i) => (
        <SectionCard
          key={section.id}
          section={section}
          plain={plain}
          actions={[
            { key: "edit", label: PLAN_SECTION_TEXT.edit, icon: <Pencil />, onSelect: () => setSheet({ open: true, section, origin: null }) },
            ...(i > 0
              ? [{ key: "up", label: PLAN_SECTION_TEXT.moveUp, icon: <ArrowUp />, onSelect: () => run(() => movePlanSectionAction({ kind, ownerId, sectionId: section.id, direction: -1 })) }]
              : []),
            ...(i < sections.length - 1
              ? [{ key: "down", label: PLAN_SECTION_TEXT.moveDown, icon: <ArrowDown />, onSelect: () => run(() => movePlanSectionAction({ kind, ownerId, sectionId: section.id, direction: 1 })) }]
              : []),
            { key: "delete", label: PLAN_SECTION_TEXT.delete, icon: <Trash2 />, destructive: true, onSelect: () => remove(section) },
          ]}
        />
      ))}
    </ul>
  );
  const dialog = (
    <SectionDialog
      open={sheet.open}
      onOpenChange={(open) => setSheet((s) => ({ ...s, open }))}
      section={sheet.section}
      origin={sheet.origin}
      onSave={save}
      unsentKey={`${ownerId}/textos`}
      description={PLAN_SECTION_TEXT.cardDescription(kind)}
    />
  );

  if (plain) {
    return (
      <section>
        <h3 className="sr-only">Textos</h3>
        {sections.length > 0 ? list : null}
        {limit}
        <div data-tool>{addButton}</div>
        {dialog}
      </section>
    );
  }
  return (
    <Card
      title={PLAN_SECTION_TEXT.cardTitle}
      description={PLAN_SECTION_TEXT.cardDescription(kind)}
      actions={sections.length > 0 ? addButton : undefined}
    >
      {limit}
      {sections.length === 0 ? <EmptyState icon={FileText} title={PLAN_SECTION_TEXT.empty} action={addButton} /> : list}
      {dialog}
    </Card>
  );
}

function SectionCard({
  section,
  plain,
  actions,
}: {
  section: PlanSectionView;
  plain: boolean;
  actions: Parameters<typeof MoreActionsMenu>[0]["actions"];
}) {
  const [expanded, setExpanded] = useState(false);
  const long = !plain && (section.body.length > LONG_BODY || section.body.split("\n").length > 4);
  const bodyId = `plan-section-${section.id}`;
  return (
    <li className={plain ? "mb-5 max-w-[38rem]" : "rounded-lg bg-secondary/60 px-4 py-3 more-contrast:border more-contrast:border-input"}>
      <div className={plain ? "flex items-center gap-1" : "flex items-start justify-between gap-3"}>
        <h3 data-flip={plain ? `heading:${section.id}` : undefined} className={cn("min-w-0", !plain && "pt-2.5", plain ? "text-body font-semibold leading-6" : "text-headline", "[overflow-wrap:anywhere]")}>{section.title}</h3>
        <MoreActionsMenu actions={actions} label={`Más opciones de «${section.title}»`} className={plain ? "-my-2 size-9 rounded-full max-md:size-11 [&_svg]:!size-[1.125rem]" : undefined} />
      </div>
      <p
        id={bodyId}
        data-flip={plain ? `body:${section.id}` : undefined}
        className={cn("mt-1 whitespace-pre-line text-body text-foreground [overflow-wrap:anywhere]", plain && "mt-0 leading-6 text-muted-foreground-vibrant", long && !expanded && "line-clamp-4")}
      >
        {section.body}
      </p>
      {long ? (
        <Button
          type="button"
          variant="link"
          className="mt-1"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? PLAN_IMPORT_TEXT.showLess : PLAN_IMPORT_TEXT.showMore}
        </Button>
      ) : null}
    </li>
  );
}
