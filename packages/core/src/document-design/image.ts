// HU-032a (D19, SDD 5.6): imágenes propias de los diseños. Misma regla que el logo (PNG o JPG,
// hasta 2 MB, por magic bytes) con un único mensaje. Las dimensiones se leen del encabezado del
// archivo (IHDR del PNG, SOFn del JPEG): el render compara lo guardado con los bytes (SDD 7.6).
import { detectSignatureImageMime } from "../professional-identity";
import { DOCUMENT_DESIGN_LIMITS } from "./contract";
import { DESIGN_TEXT } from "./text";

/** > 2 MB o vacía → DESIGN_TEXT.imageInvalid. */
export function designImageSizeError(size: number): string | null {
  if (!Number.isFinite(size) || size <= 0 || size > DOCUMENT_DESIGN_LIMITS.assetMaxBytes) return DESIGN_TEXT.imageInvalid;
  return null;
}

function u16(b: Uint8Array, i: number): number {
  return ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
}
function u32(b: Uint8Array, i: number): number {
  return (((b[i] ?? 0) << 24) >>> 0) + (((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0));
}

/** Ancho y alto en px desde el encabezado; null si no se pueden leer. */
export function readImageDimensions(
  bytes: Uint8Array,
  mime: "image/png" | "image/jpeg",
): { width: number; height: number } | null {
  if (mime === "image/png") {
    // Firma (8) + largo del chunk (4) + "IHDR" (4) + ancho (4) + alto (4).
    if (bytes.length < 24) return null;
    const ihdr = String.fromCharCode(bytes[12] ?? 0, bytes[13] ?? 0, bytes[14] ?? 0, bytes[15] ?? 0);
    if (ihdr !== "IHDR") return null;
    const width = u32(bytes, 16);
    const height = u32(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  // JPEG: recorrer segmentos hasta un SOFn (C0–CF salvo C4 DHT, C8 JPG, CC DAC).
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 3 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    let marker = bytes[i + 1] ?? 0;
    while (marker === 0xff && i + 2 < bytes.length) {
      i++;
      marker = bytes[i + 1] ?? 0;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // fin o inicio de datos sin SOF
    const len = u16(bytes, i + 2);
    if (len < 2) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (i + 8 >= bytes.length) return null;
      const height = u16(bytes, i + 5);
      const width = u16(bytes, i + 7);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    i += 2 + len;
  }
  return null;
}

/** Tamaño → tipo real (magic bytes: SVG, PDF renombrado o WebP no pasan) → dimensiones legibles. */
export function validateDesignImage(
  bytes: Uint8Array,
): { ok: true; mimeType: "image/png" | "image/jpeg"; width: number; height: number } | { ok: false; error: string } {
  const sizeError = designImageSizeError(bytes.length);
  if (sizeError) return { ok: false, error: sizeError };
  const mimeType = detectSignatureImageMime(bytes);
  if (!mimeType) return { ok: false, error: DESIGN_TEXT.imageInvalid };
  const dims = readImageDimensions(bytes, mimeType);
  if (!dims) return { ok: false, error: DESIGN_TEXT.imageInvalid };
  return { ok: true, mimeType, ...dims };
}
