// HU-032a (SDD 7.8, frames 11:3943, 11:4138, 11:4350): piezas de la tarjeta "Enviar al paciente" que
// dependen del diseño de PDF. Presentacionales (sin estado): las usa plan-pdf-actions.tsx. Sin
// predeterminado y sin PDF con diseño no se dibuja nada: la tarjeta queda igual que hoy (11:3757).
import Link from "next/link";
import { RotateCcw } from "lucide-react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { Button } from "@/components/ui";

export type PlanPdfDesignView = {
  /** Predeterminado actual del consultorio. */
  current: { name: string } | null;
  /** Diseño con que salió el último PDF. */
  lastName: string | null;
  status: "none" | "upToDate" | "designChanged";
};

/** "Diseño: Plan verde · Cambiar". */
export function PlanPdfDesignLine({ design }: { design: PlanPdfDesignView }) {
  if (!design.current) return null;
  return (
    <p className="break-words text-footnote text-muted-foreground">
      {DESIGN_TEXT.planDesignLine(design.current.name)}
      {" · "}
      <Link
        href="/plantillas/disenos"
        className="rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {DESIGN_TEXT.changeDesign}
      </Link>
    </p>
  );
}

/** "El diseño cambió desde el último PDF" + "Volver a generar". */
export function PlanPdfDesignChanged({
  design,
  disabled,
  onRegenerate,
}: {
  design: PlanPdfDesignView;
  disabled: boolean;
  onRegenerate: () => void;
}) {
  if (design.status !== "designChanged") return null;
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-warning-muted px-3 py-2">
      <p className="min-w-0 text-footnote text-foreground">{DESIGN_TEXT.designChanged}</p>
      <Button type="button" variant="ghost" size="sm" className="rounded-full" disabled={disabled} onClick={onRegenerate}>
        <RotateCcw aria-hidden />
        {DESIGN_TEXT.regenerate}
      </Button>
    </div>
  );
}

/** Pie de la tarjeta: "Último PDF: <fecha>" (+ " · Diseño: <nombre>" si salió con diseño). */
export function planPdfLastLine(hasPdf: boolean, dateLabel: string | null, design: PlanPdfDesignView | undefined): string {
  if (!hasPdf) return "Todavía no generaste el PDF.";
  return DESIGN_TEXT.lastPdfLine(dateLabel ?? "", design?.lastName ?? null);
}
