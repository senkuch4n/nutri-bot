// HU-032a-2 (SDD 8.1, D13): Plantillas › "Diseños de PDF". La galería (activos o `?vista=archivados`) con
// "Clásico" primero. Las miniaturas se arman acá (RSC) con el lienzo HTML: sin render de PDF (N11).
import { CLASSIC_PLAN_DESIGN } from "@nutri-bot/core/document-design";
import { listDocumentAssets, listDocumentDesigns } from "@nutri-bot/db/domain/documentDesigns";
import { DesignThumbnail } from "@/components/document-designer/design-thumbnail";
import { PageHeader } from "@/components/ui";
import { loadCanvasBranding } from "@/lib/document-design/canvas-branding";
import { requirePageContext } from "@/lib/tenant-context";
import { PlantillasTabs } from "../plantillas-tabs";
import { DesignGallery, type GalleryDesign } from "./gallery";

export const dynamic = "force-dynamic";

export default async function DisenosPage({ searchParams }: { searchParams: Promise<{ vista?: string | string[] }> }) {
  const ctx = await requirePageContext();
  const { vista } = await searchParams;
  const view = vista === "archivados" ? "archived" : "active";
  const [designs, branding, assets] = await Promise.all([
    listDocumentDesigns(ctx, { kind: "PLAN", status: view === "archived" ? "ARCHIVED" : "ACTIVE" }),
    loadCanvasBranding(ctx),
    listDocumentAssets(ctx),
  ]);
  const assetMap = new Map(assets.map((a) => [a.id, { id: a.id, width: a.width, height: a.height }]));
  const issuedAt = new Date();
  const dateLabel = new Intl.DateTimeFormat("es-AR", { dateStyle: "medium", timeZone: branding.timeZone });

  const thumbnails: Record<string, React.ReactNode> = {
    classic: <DesignThumbnail design={CLASSIC_PLAN_DESIGN} branding={branding} assets={assetMap} issuedAt={issuedAt} />,
  };
  for (const d of designs) {
    thumbnails[d.id] = <DesignThumbnail design={d.content} branding={branding} assets={assetMap} issuedAt={issuedAt} />;
  }
  const rows: GalleryDesign[] = designs.map((d) => ({
    id: d.id,
    name: d.name,
    isDefault: d.isDefault,
    updatedAtLabel: dateLabel.format(d.updatedAt),
  }));

  return (
    <div>
      <PageHeader title="Plantillas" description="Diseñá cómo se ve el PDF del plan alimentario que reciben tus pacientes." />
      <PlantillasTabs active="disenos" />
      <DesignGallery view={view} designs={rows} thumbnails={thumbnails} />
    </div>
  );
}
