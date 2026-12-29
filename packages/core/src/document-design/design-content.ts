// Lo que guarda un diseño: el de un plan (bloques que se acomodan solos) o un lienzo libre. Quien genera el PDF de un plan
// usa parseDocumentDesign (migrate.ts), que solo acepta el primero.
import { DOCUMENT_DESIGN_LIMITS, designContentBytes, type DocumentDesignV1 } from "./contract";
import { freeDesignSchema, type FreeDesign } from "./free/contract";
import { collectDesignAssetIds } from "./helpers";
import { migrateDocumentDesign, parseDocumentDesign, parseDocumentDesignForSave, type ParseDesignResult } from "./migrate";

export type DesignContent = DocumentDesignV1 | FreeDesign;
export type ParseContentResult = { ok: true; content: DesignContent } | (ParseDesignResult & { ok: false });

const isFree = (raw: unknown) => typeof raw === "object" && raw !== null && (raw as { kind?: unknown }).kind === "FREE";

export function isFreeDesign(content: DesignContent): content is FreeDesign {
  return content.kind === "FREE";
}

function parseFree(raw: unknown): ParseContentResult {
  const res = migrateDocumentDesign(raw, { current: 1, steps: {}, schemas: { 1: freeDesignSchema } });
  return res.ok ? { ok: true, content: res.content as unknown as FreeDesign } : res;
}

/** Al leer de la base. */
export function parseDesignContent(raw: unknown): ParseContentResult {
  return isFree(raw) ? parseFree(raw) : parseDocumentDesign(raw);
}

/** Lo que manda un editor al guardar. */
export function parseDesignContentForSave(raw: unknown): ParseContentResult {
  return isFree(raw) ? parseFree(raw) : parseDocumentDesignForSave(raw);
}

/** Ids de las imágenes que usa: únicos, en orden de aparición. */
export function collectContentAssetIds(content: DesignContent): string[] {
  if (!isFreeDesign(content)) return collectDesignAssetIds(content);
  const ids = content.pages.flatMap((page) => [
    ...(page.background.assetId ? [page.background.assetId] : []),
    ...page.elements.flatMap((el) => (el.type === "image" ? [el.assetId] : [])),
  ]);
  return [...new Set(ids)];
}

/** ¿Entra en lo que se puede guardar? */
export function designContentFits(content: DesignContent): boolean {
  const bytes = designContentBytes(content);
  return bytes !== null && bytes <= DOCUMENT_DESIGN_LIMITS.maxContentBytes;
}
