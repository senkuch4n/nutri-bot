// HU-032a-2 (SDD 8.1, 8.3): editor de un diseño. Inexistente o de otro consultorio → 404 (mismo
// resultado). Archivado → a la lista, con ese diseño elegido. Si el contenido guardado no se puede leer, no se
// abre el editor ni se reemplaza por uno en blanco: se avisa y se ofrece volver.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, CircleAlert } from "lucide-react";
import { isFreeDesign } from "@nutri-bot/core/document-design";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { listTemplates } from "@nutri-bot/db/domain";
import { getDocumentDesign, listDocumentAssets } from "@nutri-bot/db/domain/documentDesigns";
import { DesignerShell } from "@/components/document-designer/designer-shell";
import { FreeDesigner } from "@/components/free-designer/free-designer";
import { loadCanvasBranding } from "@/lib/document-design/canvas-branding";
import { requirePageContext } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

export default async function DesignEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePageContext();
  const { id } = await params;
  const design = await getDocumentDesign(ctx, id);
  if (!design) notFound();
  if (design.status === "ARCHIVED") redirect(`/plantillas/disenos?diseno=${encodeURIComponent(id)}`);

  if (!design.content) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <CircleAlert className="mx-auto mb-3 size-8 text-destructive" strokeWidth={1.75} aria-hidden />
        <h1 className="text-title-3">{design.name}</h1>
        <p role="alert" className="mt-2 text-body text-muted-foreground">
          {DESIGN_TEXT.invalidContent}
        </p>
        <Link href="/plantillas/disenos" className="mt-5 inline-flex min-h-11 items-center gap-0.5 text-callout text-primary">
          <ChevronLeft className="size-4" aria-hidden />
          Volver
        </Link>
      </div>
    );
  }

  const { id: designId, name, revision, content } = design;
  if (isFreeDesign(content)) {
    const [assets, branding] = await Promise.all([listDocumentAssets(ctx), loadCanvasBranding(ctx)]);
    return (
      <FreeDesigner
        design={{ id: designId, name, revision, content }}
        assets={assets.map((a) => ({ id: a.id, width: a.width, height: a.height }))}
        branding={{ accentColor: branding.accentColor }}
      />
    );
  }

  const [assets, branding, menus] = await Promise.all([
    listDocumentAssets(ctx),
    loadCanvasBranding(ctx),
    listTemplates({ status: "PUBLISHED", tenantId: ctx.tenantId }),
  ]);
  return (
    <DesignerShell
      design={{ id: designId, name, revision, content }}
      assets={assets.map((a) => ({ id: a.id, width: a.width, height: a.height }))}
      branding={branding}
      menus={menus.map(({ id, title }) => ({ id, title }))}
    />
  );
}
