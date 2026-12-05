import { NextResponse } from "next/server";
import { getDocumentAssetBytes } from "@nutri-bot/db/domain/documentDesigns";
import { getTenantContext } from "@/lib/tenant-context";

// HU-032a-2 (SDD 8.4): imágenes propias de los diseños (miniaturas del editor y del lienzo). Se leen
// siempre por (id, tenantId de la sesión): una imagen de otro consultorio da el mismo 404 que una
// inexistente. Mismo patrón que api/recetas/fotos/[photoId].
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_req: Request, { params }: { params: Promise<{ assetId: string }> }): Promise<Response> {
  const access = await getTenantContext();
  if (!access) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  const { assetId } = await params;
  const asset = await getDocumentAssetBytes(access, assetId);
  if (!asset) return NextResponse.json({ error: "no encontrada" }, { status: 404, headers: NO_STORE });

  return new NextResponse(new Uint8Array(asset.data), {
    headers: {
      "Content-Type": asset.mimeType,
      ...NO_STORE,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
    },
  });
}
