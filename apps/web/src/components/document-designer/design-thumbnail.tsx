// HU-032a-2 (SDD 8.3, N11): miniatura de la galería = el lienzo HTML escalado (≈ 0,3), solo la primera
// hoja, en vivo y sin CPU de PDF. Sin hooks: se renderiza en el servidor (RSC) y la galería la recibe
// como nodo. Decorativa: el nombre del diseño está al lado.
import type { DocumentDesignV1 } from "@nutri-bot/core/document-design";
import { SAMPLE_PLAN_INPUT } from "@/lib/document-design/sample-plan";
import { A4_PT, CanvasStaticPage, canvasContext, type CanvasAsset, type CanvasBranding } from "./canvas-blocks";

export const THUMBNAIL_SCALE = 0.3;

export function DesignThumbnail({
  design,
  branding,
  assets,
  issuedAt,
  scale = THUMBNAIL_SCALE,
}: {
  design: DocumentDesignV1 | null;
  branding: CanvasBranding;
  assets: ReadonlyMap<string, CanvasAsset>;
  issuedAt: Date;
  scale?: number;
}) {
  const width = A4_PT.width * scale;
  const height = A4_PT.height * scale;
  return (
    <div
      aria-hidden
      className="pointer-events-none select-none overflow-hidden rounded-md bg-white shadow-card ring-1 ring-black/5"
      style={{ width, height }}
    >
      {design ? (
        <CanvasStaticPage
          ctx={canvasContext({ design, input: SAMPLE_PLAN_INPUT, issuedAt, branding, assets, scale })}
        />
      ) : null}
    </div>
  );
}
