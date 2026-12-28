// HU-032a (SDD 6.3): normalización de las imágenes propias de los diseños con sharp. Subpath aparte
// (`@nutri-bot/db/media/design-image`) para que el bot no cargue sharp. Sin `server-only` (como
// recipe-photo.ts). Normalizar en la subida es lo que garantiza que una imagen guardada no esté
// corrupta al renderizar (react-pdf omite en silencio una imagen rota, P11) y que no lleve EXIF/GPS.
import sharp from "sharp";
import { detectSignatureImageMime } from "@nutri-bot/core";
import { DOCUMENT_DESIGN_LIMITS } from "@nutri-bot/core/document-design";

export class InvalidDesignImageError extends Error {
  constructor() {
    super("document_design:image_invalid");
    this.name = "InvalidDesignImageError";
  }
}

export type NormalizedDesignImage = {
  data: Buffer;
  mimeType: "image/png" | "image/jpeg";
  width: number;
  height: number;
};

/**
 * PNG→PNG (compressionLevel 9), JPEG→JPEG (quality 88, mozjpeg), .rotate() por EXIF, sin metadatos,
 * lado mayor ≤ 3000 px (resize "inside", sin agrandar), limitInputPixels 50_000_000, failOn "error".
 * Si la salida pasa de 2 MB o sharp no puede leerla → InvalidDesignImageError.
 */
export async function normalizeDesignImage(
  input: Buffer,
  mimeType: "image/png" | "image/jpeg",
): Promise<NormalizedDesignImage> {
  let out: { data: Buffer; info: { width: number; height: number } };
  try {
    const side = DOCUMENT_DESIGN_LIMITS.assetMaxSidePx;
    const pipeline = sharp(input, { failOn: "error", limitInputPixels: 50_000_000 })
      .rotate()
      .resize(side, side, { fit: "inside", withoutEnlargement: true });
    out = await (mimeType === "image/png"
      ? pipeline.png({ compressionLevel: 9 })
      : pipeline.jpeg({ quality: 88, mozjpeg: true })
    ).toBuffer({ resolveWithObject: true });
  } catch {
    throw new InvalidDesignImageError();
  }
  const { data, info } = out;
  if (
    data.length === 0 ||
    data.length > DOCUMENT_DESIGN_LIMITS.assetMaxBytes ||
    detectSignatureImageMime(data) !== mimeType ||
    !info.width ||
    !info.height
  ) {
    throw new InvalidDesignImageError();
  }
  return { data, mimeType, width: info.width, height: info.height };
}

/** Foto del recetario (WebP) → imagen de un diseño. La recortada sigue sin fondo, y sin el aire que la llevaba a 4:3. */
export async function recipePhotoToDesignImage(input: Buffer): Promise<NormalizedDesignImage> {
  let cutout: Buffer | null;
  try {
    const image = sharp(input, { failOn: "error", limitInputPixels: 50_000_000 });
    cutout = (await image.stats()).isOpaque ? null : await image.clone().trim().resize(900, 900, { fit: "inside", withoutEnlargement: true }).png().toBuffer();
  } catch {
    throw new InvalidDesignImageError();
  }
  return cutout ? normalizeDesignImage(cutout, "image/png") : normalizeDesignImage(input, "image/jpeg");
}
