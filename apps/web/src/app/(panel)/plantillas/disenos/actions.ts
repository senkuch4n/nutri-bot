"use server";

// HU-032a-2 (SDD 8.2): acciones de "Diseños de PDF". OWNER y STAFF hacen todo (D6). El consultorio
// sale SIEMPRE de la sesión: los envoltorios Zod no son .strict() y descartan un `tenantId` del cuerpo.
// El contenido se valida con el contrato estricto de core acá y otra vez en el dominio. Los errores de
// dominio se traducen a DESIGN_TEXT; "not_found" es idéntico para inexistente y de otro consultorio.
// Ningún log lleva contenido, nombres ni bytes.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  CLASSIC_PLAN_DESIGN,
  DESIGN_TEXT,
  blankPlanDesign,
  blankFreeDesign,
  collectContentAssetIds,
  copyDesignName,
  designImageSizeError,
  isFreeDesign,
  parseDesignContent,
  parseDesignContentForSave,
  validateDesignImage,
  validateDesignName,
  type DesignContent,
  type DocumentDesignV1,
} from "@nutri-bot/core/document-design";
import {
  DocumentDesignError,
  archiveDocumentDesign,
  createDocumentAsset,
  createDocumentDesign,
  deleteDocumentAsset,
  duplicateDocumentDesign,
  getDocumentAssetsForRender,
  getDocumentDesign,
  listDocumentDesigns,
  renameDocumentDesign,
  restoreDocumentDesign,
  saveDocumentDesign,
  setDefaultDocumentDesign,
} from "@nutri-bot/db/domain/documentDesigns";
import { getRecipePreview, getTemplate, recipesForTenant } from "@nutri-bot/db/domain";
import { InvalidDesignImageError, normalizeDesignImage, recipePhotoToDesignImage } from "@nutri-bot/db/media/design-image";
import { loadDesignBranding } from "@/lib/document-design/design-branding";
import { DesignRenderError } from "@/lib/document-design/design-render-error";
import { menuPlanInput } from "@/lib/document-design/menu-input";
import { renderDesignedPlanPdf } from "@/lib/document-design/render-plan-design";
import { SAMPLE_PLAN_INPUT, type SamplePlanInput } from "@/lib/document-design/sample-plan";
import { renderFreeDesignPdf } from "@/lib/free-design/free-pdf";
import type { SheetPhoto, SheetRecipe } from "@/lib/free-design/recipe-sheet";
import { PdfRenderBusyError, runPdfRender } from "@/lib/pdf-render-queue";
import { requireTenantContext, type TenantContext } from "@/lib/tenant-context";

export type DesignActionCode = "invalid" | "not_found" | "conflict" | "limit" | "busy" | "error";
export type DesignActionResult<T = object> = ({ ok: true } & T) | { ok: false; code: DesignActionCode; error: string };
/** `photo`: su foto, ya copiada a las imágenes del consultorio. `photoLeftOut`: tenía, y por qué no vino. */
export type DesignRecipe = SheetRecipe & { photo: SheetPhoto | null; photoLeftOut: "quota" | "error" | null };
type Fail = { ok: false; code: DesignActionCode; error: string };

const GALLERY = "/plantillas/disenos";
const TEXT_NOT_FOUND = "No encontramos ese diseño.";
const TEXT_MENU_NOT_FOUND = "No encontramos ese menú.";
const TEXT_RECIPE_NOT_FOUND = "Esa receta ya no está publicada.";
const TEXT_NO_ACCESS = "Acceso no autorizado";
const TEXT_GENERIC = "No pudimos completar la acción. Probá de nuevo.";

const fail = (code: DesignActionCode, error: string): Fail => ({ ok: false, code, error });

/** Contexto de la sesión o null (sin sesión / sin membresía / soporte de solo lectura). */
async function context(mode: "read" | "write"): Promise<TenantContext | null> {
  return requireTenantContext(mode).catch(() => null);
}

/** Error de dominio → resultado con el texto de la UI. `fallback`: texto para errores inesperados. */
function toFailure(err: unknown, fallback = TEXT_GENERIC): Fail {
  if (err instanceof DocumentDesignError) {
    switch (err.code) {
      case "not_found":
        return fail("not_found", TEXT_NOT_FOUND);
      case "conflict":
        return fail("conflict", DESIGN_TEXT.conflict);
      case "invalid":
        return fail("invalid", DESIGN_TEXT.invalidContent);
      case "design_limit":
        return fail("limit", DESIGN_TEXT.designLimit);
      case "asset_quota":
        return fail("limit", DESIGN_TEXT.assetQuota);
      case "asset_in_use":
        return fail("invalid", DESIGN_TEXT.assetInUse);
    }
  }
  if (err instanceof PdfRenderBusyError) return fail("busy", DESIGN_TEXT.renderBusy);
  console.error(`[design] action_failed error=${err instanceof Error ? err.name : "unknown"}`);
  return fail("error", fallback);
}

const idSchema = z.string().min(1).max(64);
const createSchema = z.object({ name: z.unknown(), start: z.enum(["free", "blank", "classic"]) });
const renameSchema = z.object({ id: idSchema, name: z.unknown() });
const saveSchema = z.object({
  id: idSchema,
  expectedRevision: z.number().int().min(1),
  name: z.unknown(),
  content: z.unknown(),
});
const saveAsCopySchema = z.object({ sourceId: idSchema, name: z.unknown(), content: z.unknown() });
const previewSchema = z.union([
  z.object({ system: z.literal("classic") }),
  z.object({ content: z.unknown(), menuId: idSchema.optional() }),
]);

async function allDesignNames(ctx: TenantContext): Promise<string[]> {
  const [active, archived] = await Promise.all([
    listDocumentDesigns(ctx, { kind: "PLAN", status: "ACTIVE" }),
    listDocumentDesigns(ctx, { kind: "PLAN", status: "ARCHIVED" }),
  ]);
  return [...active, ...archived].map((d) => d.name);
}

// ─── Galería ────────────────────────────────────────────────────────────────────

export async function createDocumentDesignAction(input: {
  name: string;
  start: "free" | "blank" | "classic";
}): Promise<DesignActionResult<{ id: string }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", DESIGN_TEXT.invalidContent);
  const name = validateDesignName(parsed.data.name);
  if (!name.ok) return fail("invalid", DESIGN_TEXT.nameInvalid);
  const classic = parsed.data.start === "classic";
  try {
    const { id } = await createDocumentDesign(ctx, {
      name: name.name,
      kind: "PLAN",
      origin: classic ? "SYSTEM_COPY" : "BLANK",
      sourceDesignId: null,
      content: classic ? (structuredClone(CLASSIC_PLAN_DESIGN) as DocumentDesignV1) : parsed.data.start === "free" ? blankFreeDesign() : blankPlanDesign(),
    });
    revalidatePath(GALLERY);
    return { ok: true, id };
  } catch (err) {
    return toFailure(err);
  }
}

export async function duplicateClassicAction(): Promise<DesignActionResult<{ id: string }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  try {
    const name = copyDesignName(DESIGN_TEXT.classicName, await allDesignNames(ctx));
    const { id } = await createDocumentDesign(ctx, {
      name,
      kind: "PLAN",
      origin: "SYSTEM_COPY",
      sourceDesignId: null,
      content: structuredClone(CLASSIC_PLAN_DESIGN) as DocumentDesignV1,
    });
    revalidatePath(GALLERY);
    return { ok: true, id };
  } catch (err) {
    return toFailure(err);
  }
}

export async function duplicateDocumentDesignAction(id: string): Promise<DesignActionResult<{ id: string }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail("not_found", TEXT_NOT_FOUND);
  try {
    const copy = await duplicateDocumentDesign(ctx, parsed.data);
    revalidatePath(GALLERY);
    return { ok: true, id: copy.id };
  } catch (err) {
    return toFailure(err);
  }
}

export async function renameDocumentDesignAction(input: {
  id: string;
  name: string;
}): Promise<DesignActionResult<{ revision: number }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = renameSchema.safeParse(input);
  if (!parsed.success) return fail("not_found", TEXT_NOT_FOUND);
  const name = validateDesignName(parsed.data.name);
  if (!name.ok) return fail("invalid", DESIGN_TEXT.nameInvalid);
  try {
    const res = await renameDocumentDesign(ctx, { id: parsed.data.id, name: name.name });
    revalidatePath(GALLERY);
    return { ok: true, revision: res.revision };
  } catch (err) {
    return toFailure(err);
  }
}

export async function archiveDocumentDesignAction(id: string): Promise<DesignActionResult<{ wasDefault: boolean }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail("not_found", TEXT_NOT_FOUND);
  try {
    const res = await archiveDocumentDesign(ctx, parsed.data);
    revalidatePath(GALLERY);
    return { ok: true, wasDefault: res.wasDefault };
  } catch (err) {
    return toFailure(err);
  }
}

export async function restoreDocumentDesignAction(id: string): Promise<DesignActionResult> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail("not_found", TEXT_NOT_FOUND);
  try {
    await restoreDocumentDesign(ctx, parsed.data);
    revalidatePath(GALLERY);
    return { ok: true };
  } catch (err) {
    return toFailure(err);
  }
}

export async function setDefaultDocumentDesignAction(id: string): Promise<DesignActionResult> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail("not_found", TEXT_NOT_FOUND);
  try {
    await setDefaultDocumentDesign(ctx, parsed.data);
    revalidatePath(GALLERY);
    return { ok: true };
  } catch (err) {
    return toFailure(err);
  }
}

// ─── Editor ─────────────────────────────────────────────────────────────────────

export async function saveDocumentDesignAction(input: {
  id: string;
  expectedRevision: number;
  name: string;
  content: unknown;
}): Promise<DesignActionResult<{ revision: number }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return fail("invalid", DESIGN_TEXT.invalidContent);
  const name = validateDesignName(parsed.data.name);
  if (!name.ok) return fail("invalid", DESIGN_TEXT.nameInvalid);
  const content = parseDesignContentForSave(parsed.data.content);
  if (!content.ok) return fail("invalid", DESIGN_TEXT.invalidContent);
  try {
    const res = await saveDocumentDesign(ctx, {
      id: parsed.data.id,
      expectedRevision: parsed.data.expectedRevision,
      name: name.name,
      content: content.content,
    });
    revalidatePath(GALLERY);
    return { ok: true, revision: res.revision };
  } catch (err) {
    return toFailure(err, DESIGN_TEXT.saveFailed);
  }
}

export async function saveDocumentDesignAsCopyAction(input: {
  sourceId: string;
  name: string;
  content: unknown;
}): Promise<DesignActionResult<{ id: string }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = saveAsCopySchema.safeParse(input);
  if (!parsed.success) return fail("invalid", DESIGN_TEXT.invalidContent);
  const name = validateDesignName(parsed.data.name);
  if (!name.ok) return fail("invalid", DESIGN_TEXT.nameInvalid);
  const content = parseDesignContentForSave(parsed.data.content);
  if (!content.ok) return fail("invalid", DESIGN_TEXT.invalidContent);
  try {
    const source = await getDocumentDesign(ctx, parsed.data.sourceId);
    if (!source) return fail("not_found", TEXT_NOT_FOUND);
    const { id } = await createDocumentDesign(ctx, {
      name: copyDesignName(name.name, await allDesignNames(ctx)),
      kind: "PLAN",
      origin: "DESIGN_COPY",
      sourceDesignId: source.id,
      content: content.content,
    });
    revalidatePath(GALLERY);
    return { ok: true, id };
  } catch (err) {
    return toFailure(err, DESIGN_TEXT.saveFailed);
  }
}

/** Un menú del consultorio como contenido de la hoja, o null si no existe o es de otro. */
async function menuInput(ctx: TenantContext, menuId: string): Promise<SamplePlanInput | null> {
  const template = await getTemplate(menuId, ctx.tenantId);
  return template ? menuPlanInput(template) : null;
}

/** Comidas de un menú propio, para ver la hoja con ellas. Solo se miran: el diseño no las guarda. */
export async function loadDesignMenuAction(menuId: string): Promise<DesignActionResult<{ input: SamplePlanInput }>> {
  const ctx = await context("read");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = idSchema.safeParse(menuId);
  if (!parsed.success) return fail("not_found", TEXT_MENU_NOT_FOUND);
  try {
    const input = await menuInput(ctx, parsed.data);
    return input ? { ok: true, input } : fail("not_found", TEXT_MENU_NOT_FOUND);
  } catch (err) {
    return toFailure(err);
  }
}

/**
 * Una receta publicada para ponerla en un lienzo. Es una copia: el diseño no queda atado a la receta. Su foto pasa a ser una
 * imagen más del consultorio (la misma receta dos veces usa la misma); si no se puede, la receta viene igual, sin foto.
 */
export async function loadDesignRecipeAction(recipeId: string): Promise<DesignActionResult<{ recipe: DesignRecipe }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = idSchema.safeParse(recipeId);
  if (!parsed.success) return fail("not_found", TEXT_RECIPE_NOT_FOUND);
  try {
    const found = await getRecipePreview(parsed.data, ctx.tenantId);
    if (!found || found.status !== "PUBLISHED") return fail("not_found", TEXT_RECIPE_NOT_FOUND);
    const { name, yieldPortions, portionHousehold, ingredients, preparation, tips, sourceName } = found;
    const recipe = { name, yieldPortions, portionHousehold, ingredients, preparation, tips, sourceName, photoCredit: found.photo?.credit ?? null };
    return { ok: true, recipe: { ...recipe, ...(await copyRecipePhoto(ctx, found.photo?.id ?? null)) } };
  } catch (err) {
    return toFailure(err);
  }
}

async function copyRecipePhoto(ctx: TenantContext, photoId: string | null): Promise<Pick<DesignRecipe, "photo" | "photoLeftOut">> {
  if (!photoId) return { photo: null, photoLeftOut: null };
  try {
    const bytes = await recipesForTenant(ctx.tenantId).getPhotoBytes(photoId, "full");
    if (!bytes) return { photo: null, photoLeftOut: "error" };
    const { id, width, height } = await createDocumentAsset(ctx, await recipePhotoToDesignImage(bytes.data));
    return { photo: { id, width, height }, photoLeftOut: null };
  } catch (err) {
    const quota = err instanceof DocumentDesignError && err.code === "asset_quota";
    if (!quota) console.error(`[design] recipe_photo_failed error=${err instanceof Error ? err.name : "unknown"}`);
    return { photo: null, photoLeftOut: quota ? "quota" : "error" };
  }
}

/** PDF real: un lienzo libre tal cual, o un diseño de plan con la paciente ficticia y el plan de ejemplo o un menú propio (`menuId`). Nunca lee pacientes ni planes. */
export async function previewDocumentDesignAction(
  input: { content: unknown; menuId?: string } | { system: "classic" },
): Promise<DesignActionResult<{ pdfBase64: string }>> {
  const ctx = await context("read");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsedInput = previewSchema.safeParse(input);
  if (!parsedInput.success) return fail("invalid", DESIGN_TEXT.invalidContent);
  let design: DesignContent;
  if ("system" in parsedInput.data) {
    design = CLASSIC_PLAN_DESIGN;
  } else {
    const parsed = parseDesignContent(parsedInput.data.content);
    if (!parsed.ok) return fail("invalid", DESIGN_TEXT.invalidContent);
    design = parsed.content;
  }
  const menuId = "system" in parsedInput.data ? undefined : parsedInput.data.menuId;
  try {
    const plan = menuId === undefined ? SAMPLE_PLAN_INPUT : await menuInput(ctx, menuId);
    if (!plan) return fail("not_found", TEXT_MENU_NOT_FOUND);
    const ids = collectContentAssetIds(design);
    const [assets, branding] = await Promise.all([getDocumentAssetsForRender(ctx, ids), loadDesignBranding(ctx)]);
    if (ids.some((id) => !assets.has(id))) return fail("invalid", DESIGN_TEXT.invalidContent);
    const pdf = await runPdfRender(() =>
      isFreeDesign(design)
        ? renderFreeDesignPdf(design, "Diseño", assets)
        : renderDesignedPlanPdf(design, { ...plan, issuedAt: new Date() }, branding, assets),
    );
    return { ok: true, pdfBase64: Buffer.from(pdf).toString("base64") };
  } catch (err) {
    if (err instanceof DesignRenderError) {
      console.error(`[design] preview_failed reason=${err.reason}`);
      return fail("invalid", DESIGN_TEXT.invalidContent);
    }
    return toFailure(err);
  }
}

// ─── Imágenes ───────────────────────────────────────────────────────────────────

export async function uploadDocumentAssetAction(
  formData: FormData,
): Promise<DesignActionResult<{ asset: { id: string; width: number; height: number } }>> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const file = formData.get("file");
  if (!(file instanceof File)) return fail("invalid", DESIGN_TEXT.imageInvalid);
  // El tamaño se mira antes de leer los bytes.
  if (designImageSizeError(file.size)) return fail("invalid", DESIGN_TEXT.imageInvalid);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const checked = validateDesignImage(bytes);
  if (!checked.ok) return fail("invalid", DESIGN_TEXT.imageInvalid);
  try {
    const normalized = await normalizeDesignImage(Buffer.from(bytes), checked.mimeType);
    const asset = await createDocumentAsset(ctx, normalized);
    return { ok: true, asset: { id: asset.id, width: asset.width, height: asset.height } };
  } catch (err) {
    if (err instanceof InvalidDesignImageError) return fail("invalid", DESIGN_TEXT.imageInvalid);
    return toFailure(err);
  }
}

export async function deleteDocumentAssetAction(id: string): Promise<DesignActionResult> {
  const ctx = await context("write");
  if (!ctx) return fail("error", TEXT_NO_ACCESS);
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail("not_found", TEXT_NOT_FOUND);
  try {
    await deleteDocumentAsset(ctx, parsed.data);
    return { ok: true };
  } catch (err) {
    return toFailure(err);
  }
}
