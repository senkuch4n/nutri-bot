// Plantillas › Diseños de PDF. Las hojas se dibujan acá (RSC) con el lienzo HTML del editor: sin render de PDF.
import type { ReactNode } from "react";
import { CLASSIC_DESIGN_ID, CLASSIC_PLAN_DESIGN, isFreeDesign, type DesignContent } from "@nutri-bot/core/document-design";
import { listDocumentAssets, listDocumentDesigns } from "@nutri-bot/db/domain/documentDesigns";
import { CanvasStaticPage, canvasContext } from "@/components/document-designer/canvas-blocks";
import { FreeStaticPage } from "@/components/free-designer/free-page";
import { loadCanvasBranding } from "@/lib/document-design/canvas-branding";
import { SAMPLE_PLAN_INPUT } from "@/lib/document-design/sample-plan";
import { requirePageContext } from "@/lib/tenant-context";
import { toDesignViews } from "./design-view";
import { DesignsView } from "./designs-view";

export const dynamic = "force-dynamic";

export default async function DisenosPage() {
  const ctx = await requirePageContext();
  const [active, archived, branding, assets] = await Promise.all([
    listDocumentDesigns(ctx, { kind: "PLAN", status: "ACTIVE" }),
    listDocumentDesigns(ctx, { kind: "PLAN", status: "ARCHIVED" }),
    loadCanvasBranding(ctx),
    listDocumentAssets(ctx),
  ]);
  const assetMap = new Map(assets.map((a) => [a.id, { id: a.id, width: a.width, height: a.height }]));
  const issuedAt = new Date();
  const draw = (design: DesignContent) => isFreeDesign(design) ? (
    <FreeStaticPage page={design.pages[0]!} />
  ) : (
    <CanvasStaticPage ctx={canvasContext({ design, input: SAMPLE_PLAN_INPUT, issuedAt, branding, assets: assetMap, scale: 1 })} />
  );
  const sheets: Record<string, ReactNode> = { [CLASSIC_DESIGN_ID]: draw(CLASSIC_PLAN_DESIGN) };
  for (const { id, content } of [...active, ...archived]) if (content) sheets[id] = draw(content);

  return <DesignsView designs={toDesignViews({ active, archived, timeZone: branding.timeZone })} sheets={sheets} />;
}
