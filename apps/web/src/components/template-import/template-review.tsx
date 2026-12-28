"use client";

import { useId, useState, useTransition } from "react";
import { ChevronDown } from "lucide-react";
import { PLAN_IMPORT_TEXT, templateHintText, unplacedCount, type TemplateImportHint } from "@nutri-bot/core";
import { dismissTemplateHintAction, publishTemplateAction } from "@/app/(panel)/plantillas/import-actions";
import { useConfirm } from "@/components/confirm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { Button } from "@/components/ui";
import { notify } from "@/lib/notify";
import { useTrackSave } from "@/lib/track-save";
import { cn } from "@/lib/utils";
import { LinkRecipeDialog } from "./link-recipe-dialog";
import { MoveUnplacedDialog } from "./move-unplaced-dialog";
import type { TemplateReviewProps } from "./types";

/** Textos sin ubicar más largos que esto se muestran plegados (line-clamp-3). */
const LONG_UNPLACED = 200;
const ROW = "flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-1";
const PILL = "rounded-full bg-background shadow-card max-lg:h-11";
const PLAIN = "rounded-full text-muted-foreground-vibrant hover:text-foreground max-lg:h-11";

/**
 * HU-020 (SDD 7.2): revisión de un borrador importado de PDF: "Publicar", el texto sin ubicar que
 * la frena y los avisos del importador. Solo se monta si la plantilla es borrador.
 */
export function TemplateReview({ templateId, hints, meals, sections }: TemplateReviewProps) {
  const [pending, startTransition] = useTransition();
  const track = useTrackSave();
  const whyId = useId();
  const unplaced = hints.filter((h): h is Extract<TemplateImportHint, { kind: "UNPLACED" }> => h.kind === "UNPLACED");
  const notices = hints.filter((h) => h.kind !== "UNPLACED");
  // Son para leer, y abiertos dejan la comida lejos. Arrancan abiertos solo si alguno pide decidir: vincular una receta.
  const [noticesOpen] = useState(() => notices.some((h) => h.kind === "RECIPE_SUGGESTION"));
  const blocked = unplacedCount(hints);

  function publish() {
    startTransition(async () => {
      const r = await track(publishTemplateAction({ templateId }));
      if (r.ok) notify.saved(PLAN_IMPORT_TEXT.published);
      else notify.error(r.error);
    });
  }

  return (
    <section aria-label="Revisión del borrador" className="mt-4 rounded-[1.25rem] bg-muted p-4 more-contrast:border more-contrast:border-input">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 max-w-[26rem]">
          <h3 className="text-balance text-headline">
            <span className="text-warning">{PLAN_IMPORT_TEXT.draftChip}. </span>
            {blocked === 0 ? "Listo para publicar" : blocked === 1 ? "Falta ubicar una línea" : `Faltan ubicar ${blocked} líneas`}
          </h3>
          <p id={whyId} className="mt-0.5 text-pretty text-body text-muted-foreground-vibrant">
            {blocked === 0
              ? "Dale una última mirada y publicalo para poder usarlo con tus pacientes."
              : `El PDF ${blocked === 1 ? "la trae, pero no dice en qué comida va" : "las trae, pero no dice en qué comida van"}.`}
          </p>
        </div>
        <Button
          type="button"
          loading={pending}
          disabled={blocked > 0}
          aria-describedby={whyId}
          onClick={publish}
          className="h-11 shrink-0 rounded-full px-5 disabled:bg-fill-hover disabled:text-placeholder disabled:opacity-100"
        >
          {pending ? PLAN_IMPORT_TEXT.publishing : "Publicar"}
        </Button>
      </div>

      {unplaced.length > 0 ? (
        <ul aria-label={PLAN_IMPORT_TEXT.unplacedTitle} className="mt-3">
          {unplaced.map((hint) => (
            <UnplacedRow key={hint.id} templateId={templateId} hint={hint} meals={meals} sections={sections} />
          ))}
        </ul>
      ) : null}

      {notices.length > 0 ? (
        <details open={noticesOpen} className="group mt-1">
          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-1 rounded-lg text-callout text-muted-foreground hover:text-foreground max-lg:min-h-11 [&::-webkit-details-marker]:hidden">
            {notices.length === 1 ? "1 aviso" : `${notices.length} avisos`} del importador
            <ChevronDown className="size-4 transition-transform duration-release ease-out-soft group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
          </summary>
          <ul>
            {notices.map((hint) => (
              <HintRow key={hint.id} templateId={templateId} hint={hint} />
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

function HintRow({ templateId, hint }: { templateId: string; hint: TemplateImportHint }) {
  const [pending, startTransition] = useTransition();
  const track = useTrackSave();
  const [linking, setLinking] = useState(false);

  function dismiss() {
    startTransition(async () => {
      const r = await track(dismissTemplateHintAction({ templateId, hintId: hint.id }));
      if (!r.ok) notify.error(r.error);
    });
  }

  const isSuggestion = hint.kind === "RECIPE_SUGGESTION";
  return (
    <li className={ROW}>
      <p className="min-w-0 flex-1 text-pretty [overflow-wrap:anywhere]">{templateHintText(hint)}</p>
      <div className="flex shrink-0 items-center gap-1">
        {isSuggestion && hint.itemId ? (
          <>
            <Button type="button" variant="secondary" className={PILL} onClick={() => setLinking(true)} disabled={pending}>
              {PLAN_IMPORT_TEXT.recipeLink}
            </Button>
            <Button type="button" variant="ghost" className={PLAIN} loading={pending} onClick={dismiss}>
              {PLAN_IMPORT_TEXT.recipeKeepText}
            </Button>
            <LinkRecipeDialog
              open={linking}
              onClose={() => setLinking(false)}
              templateId={templateId}
              hintId={hint.id}
              label={hint.label}
              recipeName={hint.recipeName}
            />
          </>
        ) : (
          <Button type="button" variant="ghost" className={PLAIN} loading={pending} onClick={dismiss}>
            {PLAN_IMPORT_TEXT.hintDone}
          </Button>
        )}
      </div>
    </li>
  );
}

function UnplacedRow({
  templateId,
  hint,
  meals,
  sections,
}: {
  templateId: string;
  hint: Extract<TemplateImportHint, { kind: "UNPLACED" }>;
  meals: TemplateReviewProps["meals"];
  sections: TemplateReviewProps["sections"];
}) {
  const confirm = useConfirm();
  const [pending, startTransition] = useTransition();
  const track = useTrackSave();
  const [expanded, setExpanded] = useState(false);
  const [moveTo, setMoveTo] = useState<"meal" | "section" | null>(null);
  const textId = useId();
  const long = hint.text.length > LONG_UNPLACED;

  async function discard() {
    const ok = await confirm({
      title: `${PLAN_IMPORT_TEXT.discard} esta línea`,
      description: "No se guarda en ningún lado. No se puede deshacer.",
      confirmLabel: PLAN_IMPORT_TEXT.discard,
    });
    if (!ok) return;
    startTransition(async () => {
      const r = await track(dismissTemplateHintAction({ templateId, hintId: hint.id }));
      if (!r.ok) notify.error(r.error);
    });
  }

  return (
    <li className={ROW}>
      <div className="min-w-0 flex-1 basis-60">
        <p id={textId} className={cn("whitespace-pre-line text-pretty [overflow-wrap:anywhere]", long && !expanded && "line-clamp-3")}>
          {hint.text}
        </p>
        {long ? (
          <Button type="button" variant="link" aria-expanded={expanded} aria-controls={textId} onClick={() => setExpanded((v) => !v)}>
            {expanded ? PLAN_IMPORT_TEXT.showLess : PLAN_IMPORT_TEXT.showMore}
          </Button>
        ) : null}
        <p className="text-subheadline text-muted-foreground">{PLAN_IMPORT_TEXT.unplacedPage(hint.page)}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="secondary" className={PILL} disabled={pending}>
              Ubicar
              <ChevronDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuItem disabled={meals.length === 0} onSelect={() => setMoveTo("meal")}>
              {PLAN_IMPORT_TEXT.moveToMeal}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMoveTo("section")}>{PLAN_IMPORT_TEXT.moveToSection}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button type="button" variant="ghost" className={PLAIN} loading={pending} onClick={discard}>
          {PLAN_IMPORT_TEXT.discard}
        </Button>
      </div>
      <MoveUnplacedDialog
        target={moveTo}
        onClose={() => setMoveTo(null)}
        templateId={templateId}
        hintId={hint.id}
        meals={meals}
        sections={sections}
      />
    </li>
  );
}
