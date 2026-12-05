"use client";

import { useState, useTransition } from "react";
import { FileDown, Send } from "lucide-react";
import { Button, FormError } from "@/components/ui";
import { notify } from "@/lib/notify";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { generatePlanPdfAction, sendPlanWhatsAppAction } from "./actions";
import { PlanPdfDesignChanged, PlanPdfDesignLine, planPdfLastLine, type PlanPdfDesignView } from "./plan-pdf-design";

type PdfActionResult = { ok: boolean; error?: string; code?: string };
type PdfAction = (id: string, opts?: { useLegacy?: boolean }) => Promise<PdfActionResult>;

export function PlanPdfActions({
  planId,
  hasPdf,
  pdfGeneratedAtLabel,
  patientPhone,
  design,
}: {
  planId: string;
  hasPdf: boolean;
  pdfGeneratedAtLabel: string | null;
  patientPhone: string;
  /** HU-032a: diseño de PDF predeterminado y del último PDF (SDD 7.8). Sin él, la tarjeta es la de siempre. */
  design?: PlanPdfDesignView;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<"pdf" | "whatsapp" | null>(null);
  // HU-032a (Q7): si falló el diseño, "Generar con Clásico" repite la MISMA acción con el legacy.
  const [retryLegacy, setRetryLegacy] = useState<(() => void) | null>(null);

  function run(kind: "pdf" | "whatsapp", action: PdfAction, onSuccess: () => void, opts?: { useLegacy: true }) {
    setError(null);
    setRetryLegacy(null);
    setRunning(kind);
    startTransition(async () => {
      const res = await action(planId, opts);
      if (!res.ok) {
        setError(res.error ?? "Ocurrió un error");
        if (res.code === "design_render_failed") {
          setRetryLegacy(() => () => run(kind, action, onSuccess, { useLegacy: true }));
        }
      } else onSuccess();
      setRunning(null);
    });
  }

  const generate = () => run("pdf", generatePlanPdfAction, () => notify.saved("PDF generado"));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="rounded-full hover:bg-black/[0.05]"
          disabled={pending}
          loading={pending && running === "pdf"}
          onClick={generate}
        >
          {pending && running === "pdf" ? null : <FileDown aria-hidden />}
          {pending && running === "pdf" ? "Generando…" : "Generar PDF"}
        </Button>
        <Button
          type="button"
          size="sm"
          className="rounded-full bg-foreground text-background hover:bg-foreground/85 pressed:bg-foreground/75"
          disabled={pending}
          loading={pending && running === "whatsapp"}
          onClick={() =>
            run("whatsapp", sendPlanWhatsAppAction, () =>
              notify.info(`Encolado para enviar por WhatsApp a ${patientPhone}.`),
            )
          }
        >
          {pending && running === "whatsapp" ? null : <Send aria-hidden />}
          {pending && running === "whatsapp" ? "Enviando…" : "Enviar por WhatsApp"}
        </Button>
      </div>
      {design ? <PlanPdfDesignLine design={design} /> : null}
      <p className="break-words text-footnote text-muted-foreground">{planPdfLastLine(hasPdf, pdfGeneratedAtLabel, design)}</p>
      {design ? <PlanPdfDesignChanged design={design} disabled={pending} onRegenerate={generate} /> : null}
      <FormError message={error} />
      {retryLegacy ? (
        <Button type="button" variant="ghost" size="sm" className="rounded-full hover:bg-black/[0.05]" disabled={pending} onClick={retryLegacy}>
          {DESIGN_TEXT.generateWithClassic}
        </Button>
      ) : null}
    </div>
  );
}
