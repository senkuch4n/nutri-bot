"use client";

import { useState, useTransition } from "react";
import { FileDown, Send } from "lucide-react";
import { Button, FormError } from "@/components/ui";
import { notify } from "@/lib/notify";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { generatePlanPdfAction, sendPlanWhatsAppAction } from "./actions";
import { PlanPdfDesignChanged, PlanPdfDesignLine, planPdfLastLine, type PlanPdfDesignView } from "./plan-pdf-design";

type PdfActionResult = { ok: boolean; error?: string; code?: string };
type PdfAction = (id: string, opts?: { useSystem?: boolean }) => Promise<PdfActionResult>;

export interface PlanPdfView {
  hasPdf: boolean;
  generatedAtLabel: string | null;
  patientPhone: string;
  /** HU-032a: diseño de PDF predeterminado y del último PDF (SDD 7.8). */
  design: PlanPdfDesignView;
}

/** Baja el último PDF guardado. Con fetch y no con un link: si falla, se dice en la pantalla en vez de bajar un archivo roto. */
async function downloadPlanPdf(patientId: string, planId: string): Promise<boolean> {
  try {
    const res = await fetch(`/pacientes/${patientId}/planes/${planId}/pdf`, { cache: "no-store" });
    // Con la sesión vencida la respuesta es la página de ingreso, no un PDF.
    if (!res.ok || !res.headers.get("Content-Type")?.startsWith("application/pdf")) return false;
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "plan.pdf";
    document.body.append(link);
    link.click();
    link.remove();
    // Safari lee el archivo después del clic.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return true;
  } catch {
    return false;
  }
}

/** Generar, bajar y enviar el PDF. `ready`: espera a que se guarde lo que se está cambiando y dice si se puede seguir; el PDF sale de la base. */
export function usePlanPdf(planId: string, patientId: string, { patientPhone }: Pick<PlanPdfView, "patientPhone">, ready: () => Promise<boolean>) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState<"pdf" | "whatsapp" | "download" | null>(null);
  // HU-032a (Q7): si falló el diseño, "Generar con el de Numa" repite la MISMA acción con el diseño del sistema.
  const [retrySystem, setRetrySystem] = useState<(() => void) | null>(null);

  function run(kind: "pdf" | "whatsapp", action: PdfAction, onSuccess: () => void | Promise<void>, opts?: { useSystem: true }) {
    setError(null);
    setRetrySystem(null);
    setRunning(kind);
    startTransition(async () => {
      if (await ready()) {
        const res = await action(planId, opts);
        if (res.ok) await onSuccess();
        else {
          setError(res.error ?? "Ocurrió un error");
          if (res.code === "design_render_failed") {
            setRetrySystem(() => () => run(kind, action, onSuccess, { useSystem: true }));
          }
        }
      } else setError("Hay un cambio sin guardar. Revisalo y probá de nuevo.");
      setRunning(null);
    });
  }

  function download() {
    setError(null);
    setRetrySystem(null);
    setRunning("download");
    startTransition(async () => {
      if (!(await downloadPlanPdf(patientId, planId))) setError("No se pudo descargar el PDF. Probá de nuevo.");
      setRunning(null);
    });
  }

  return {
    pending,
    running: pending ? running : null,
    error,
    retrySystem,
    download,
    generate: () => run("pdf", generatePlanPdfAction, async () => {
      if (await downloadPlanPdf(patientId, planId)) notify.saved("PDF generado y descargado");
      else setError("El PDF se generó, pero no se pudo descargar. Probá con «Descargar».");
    }),
    send: () => run("whatsapp", sendPlanWhatsAppAction, () => notify.info(`Encolado para enviar por WhatsApp a ${patientPhone}.`)),
  };
}
type PlanPdf = ReturnType<typeof usePlanPdf>;

export function PlanPdfButtons({ pdf: { pending, running, generate, send } }: { pdf: PlanPdf }) {
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="shrink-0 rounded-full px-3.5 font-normal hover:bg-black/[0.05] max-md:h-11"
        disabled={pending}
        loading={running === "pdf"}
        onClick={generate}
      >
        {running === "pdf" ? null : <FileDown aria-hidden className="max-sm:hidden" />}
        {running === "pdf" ? "Generando…" : <span><span className="max-sm:sr-only">Generar </span>PDF</span>}
      </Button>
      <Button
        type="button"
        className="shrink-0 rounded-full bg-foreground px-4 text-background hover:bg-foreground/85 pressed:bg-foreground/75 max-md:h-11"
        disabled={pending}
        loading={running === "whatsapp"}
        onClick={send}
      >
        {running === "whatsapp" ? null : <Send aria-hidden className="max-sm:hidden" />}
        {running === "whatsapp" ? "Enviando…" : <span>Enviar<span className="max-sm:sr-only"> por WhatsApp</span></span>}
      </Button>
    </>
  );
}

/** Lo que hay que atender del PDF: una falla, o que el diseño cambió. Si está todo bien, nada. */
export function PlanPdfNotices({ pdf, design }: { pdf: PlanPdf; design: PlanPdfDesignView }) {
  if (!pdf.error && design.status !== "designChanged") return null;
  return (
    <div className="mb-3 space-y-2">
      <PlanPdfDesignChanged design={design} disabled={pdf.pending} onRegenerate={pdf.generate} />
      <FormError message={pdf.error} />
      {pdf.retrySystem ? (
        <Button type="button" variant="ghost" size="sm" className="rounded-full hover:bg-black/[0.05]" disabled={pdf.pending} onClick={pdf.retrySystem}>
          {DESIGN_TEXT.generateWithSystem}
        </Button>
      ) : null}
    </div>
  );
}

/** "Último PDF: …", para bajarlo de nuevo, y con qué diseño sale el próximo. */
export function PlanPdfAbout({ pdf, hasPdf, generatedAtLabel, design }: PlanPdfView & { pdf: PlanPdf }) {
  return (
    <div className="space-y-0.5 sm:text-right">
      <p className="break-words text-footnote text-muted-foreground">
        {planPdfLastLine(hasPdf, generatedAtLabel, design)}
        {hasPdf ? (
          <>
            {" · "}
            <button
              type="button"
              disabled={pdf.pending}
              onClick={pdf.download}
              className="touch-target relative rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50"
            >
              {pdf.running === "download" ? "Descargando…" : "Descargar"}
            </button>
          </>
        ) : null}
      </p>
      <PlanPdfDesignLine design={design} />
    </div>
  );
}
