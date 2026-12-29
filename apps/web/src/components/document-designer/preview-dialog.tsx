"use client";

// HU-032a-2 (SDD 8.1 4a/4b, Q2): vista previa = el PDF real con la paciente ficticia. Desde 1024 px, un
// modal con <iframe> de un blob URL (el visor del navegador pagina); más chico, el PDF se abre en una
// pestaña nueva (visor del sistema). La pestaña se abre en el mismo clic (antes del await) para que el
// navegador no la bloquee. El blob URL se revoca al cerrar.
import { useCallback, useEffect, useRef, useState } from "react";
import { Download, LoaderCircle } from "lucide-react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { previewDocumentDesignAction } from "@/app/(panel)/plantillas/disenos/actions";
import { buttonVariants } from "@/components/primitives/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/primitives/dialog";
import { FormError } from "@/components/ui";
import { cn } from "@/lib/utils";
import { notify } from "@/lib/notify";

export type PreviewRequest = { content: unknown; menuId?: string } | { system: "classic" };

const WIDE_QUERY = "(min-width: 1024px)";

function pdfBlobUrl(base64: string): string {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
}

type State = { status: "closed" } | { status: "loading" } | { status: "ready"; url: string } | { status: "error"; error: string };

/**
 * `open(request, title)` abre la vista previa. Devuelve también el `dialog` a montar (una vez) en el
 * componente que la usa.
 */
export function usePdfPreview() {
  const [state, setState] = useState<State>({ status: "closed" });
  const [title, setTitle] = useState("");
  const [sample, setSample] = useState(true);
  const urlRef = useRef<string | null>(null);
  const runRef = useRef(0);

  const revoke = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }, []);

  useEffect(() => revoke, [revoke]);

  const close = useCallback(() => {
    runRef.current++;
    revoke();
    setState({ status: "closed" });
  }, [revoke]);

  const open = useCallback(
    async (request: PreviewRequest, name: string) => {
      const run = ++runRef.current;
      const wide = window.matchMedia(WIDE_QUERY).matches;
      if (!wide) {
        // Pestaña nueva abierta en el gesto; se le pone la URL cuando el PDF está listo.
        const tab = window.open("", "_blank");
        const res = await previewDocumentDesignAction(request);
        if (!res.ok) {
          tab?.close();
          notify.error(res.error);
          return;
        }
        const url = pdfBlobUrl(res.pdfBase64);
        if (tab) tab.location.href = url;
        else window.location.assign(url);
        // La pestaña ya cargó el blob: se libera más tarde (no se puede saber cuándo terminó de leerlo).
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return;
      }
      revoke();
      setTitle(name);
      setSample(!("content" in request && (request.content as { kind?: string } | null)?.kind === "FREE"));
      setState({ status: "loading" });
      const res = await previewDocumentDesignAction(request);
      if (run !== runRef.current) return; // se cerró o se pidió otra mientras tanto
      if (!res.ok) {
        setState({ status: "error", error: res.error });
        return;
      }
      const url = pdfBlobUrl(res.pdfBase64);
      urlRef.current = url;
      setState({ status: "ready", url });
    },
    [revoke],
  );

  const dialog = (
    <Dialog open={state.status !== "closed"} onOpenChange={(o) => (o ? null : close())}>
      <DialogContent className="flex h-[90dvh] max-w-4xl flex-col gap-3 p-4 sm:p-5">
        <DialogHeader className="pr-10">
          <DialogTitle>Vista previa · {title}</DialogTitle>
          <DialogDescription>{sample ? "Con una paciente de ejemplo. Así sale el PDF." : "Así sale el PDF."}</DialogDescription>
          {/* El que tiene la paciente de ejemplo no se entrega: solo se baja el del lienzo libre. */}
          {!sample && state.status === "ready" ? (
            <a href={state.url} download={`${title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "Diseño"}.pdf`} className={cn(buttonVariants({ size: "sm" }), "ink-accent absolute right-14 top-4 rounded-full px-4 sm:top-5")}>
              <Download aria-hidden />
              Descargar
            </a>
          ) : null}
        </DialogHeader>
        <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-secondary">
          {state.status === "loading" ? (
            <div role="status" className="absolute inset-0 grid place-items-center text-callout text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                {DESIGN_TEXT.previewLoading}
              </span>
            </div>
          ) : null}
          {state.status === "error" ? (
            <div className="absolute inset-0 grid place-items-center p-6 text-center">
              <FormError message={state.error} />
            </div>
          ) : null}
          {state.status === "ready" ? (
            <iframe title={`Vista previa del PDF · ${title}`} src={state.url} className="size-full border-0 bg-white" />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );

  return { open, dialog };
}
