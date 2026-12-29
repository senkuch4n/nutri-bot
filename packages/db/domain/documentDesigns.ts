// HU-032a (NutriBot Studio, SDD 6.1): diseños de PDF e imágenes propias del consultorio.
// Subpath propio (`@nutri-bot/db/domain/documentDesigns`), NO reexportado desde domain/index.ts: el
// bot no carga zod ni el contrato. Consumidor: solo apps/web.
//
// Reglas: todo `where` lleva el tenantId de quien llama (contexto de la sesión). Un id de otro
// consultorio se comporta igual que uno inexistente (null en lecturas, "not_found" en escrituras).
// Un diseño es de un plan o un lienzo libre (`kind` dentro del contenido): un libre nunca es el predeterminado, y guardar
// no cambia uno por otro, así que la generación de un plan nunca se encuentra con uno.
// Ninguna función loguea contenido ni nombres; los errores llevan solo el código.
import { createHash } from "node:crypto";
import {
  DOCUMENT_DESIGN_LIMITS,
  DOCUMENT_DESIGN_SCHEMA_VERSION,
  collectContentAssetIds,
  copyDesignName,
  isFreeDesign,
  parseDesignContent,
  parseDesignContentForSave,
  validateDesignName,
  type DesignContent,
  type ParseContentResult,
} from "@nutri-bot/core/document-design";
import { prisma, type Prisma } from "../index";
import type { TenantRef } from "./tenantScope";

export type DesignActor = TenantRef & { userId: string };

export type DocumentDesignErrorCode =
  | "not_found"
  | "conflict"
  | "invalid"
  | "design_limit"
  | "asset_quota"
  | "asset_in_use";

export class DocumentDesignError extends Error {
  readonly code: DocumentDesignErrorCode;
  constructor(code: DocumentDesignErrorCode) {
    super(`document_design:${code}`);
    this.name = "DocumentDesignError";
    this.code = code;
  }
}

export type DocumentDesignSummary = {
  id: string;
  name: string;
  status: "ACTIVE" | "ARCHIVED";
  isDefault: boolean;
  revision: number;
  origin: "BLANK" | "SYSTEM_COPY" | "DESIGN_COPY";
  updatedAt: Date;
  /** Migrado; null si no parsea (la galería muestra miniatura vacía). */
  content: DesignContent | null;
};
export type DocumentDesignRecord = DocumentDesignSummary & {
  contentError: (ParseContentResult & { ok: false }) | null;
};

type Tx = Prisma.TransactionClient;

const SUMMARY_SELECT = {
  id: true,
  name: true,
  status: true,
  isDefault: true,
  revision: true,
  origin: true,
  updatedAt: true,
  content: true,
} as const satisfies Prisma.DocumentDesignSelect;

type SummaryRow = Prisma.DocumentDesignGetPayload<{ select: typeof SUMMARY_SELECT }>;

function toRecord(row: SummaryRow): DocumentDesignRecord {
  const parsed = parseDesignContent(row.content);
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    isDefault: row.isDefault,
    revision: row.revision,
    origin: row.origin,
    updatedAt: row.updatedAt,
    content: parsed.ok ? parsed.content : null,
    contentError: parsed.ok ? null : parsed,
  };
}

const errorCode = (err: unknown): string | undefined => (err as { code?: unknown } | null)?.code as string | undefined;

// ─── Lecturas ───────────────────────────────────────────────────────────────────

/** Orden: el predeterminado primero, después el más reciente. */
export async function listDocumentDesigns(
  t: TenantRef,
  q: { kind: "PLAN"; status: "ACTIVE" | "ARCHIVED" },
): Promise<DocumentDesignSummary[]> {
  const rows = await prisma.documentDesign.findMany({
    where: { tenantId: t.tenantId, kind: q.kind, status: q.status },
    orderBy: [{ isDefault: "desc" }, { updatedAt: "desc" }],
    select: SUMMARY_SELECT,
  });
  return rows.map((row) => {
    const { contentError: _omit, ...summary } = toRecord(row);
    return summary;
  });
}

/** null = inexistente u otro consultorio. */
export async function getDocumentDesign(t: TenantRef, id: string): Promise<DocumentDesignRecord | null> {
  const row = await prisma.documentDesign.findFirst({ where: { id, tenantId: t.tenantId }, select: SUMMARY_SELECT });
  return row ? toRecord(row) : null;
}

/** Predeterminado ACTIVO del consultorio. `content` CRUDO: lo parsea el render (si falla → fallo de render). */
export async function getDefaultDocumentDesign(
  t: TenantRef,
  kind: "PLAN",
): Promise<{ id: string; name: string; revision: number; content: unknown } | null> {
  return prisma.documentDesign.findFirst({
    where: { tenantId: t.tenantId, kind, isDefault: true, status: "ACTIVE" },
    select: { id: true, name: true, revision: true, content: true },
  });
}

// ─── Validación compartida de escrituras ────────────────────────────────────────

function validContent(raw: unknown): DesignContent {
  const parsed = parseDesignContentForSave(raw);
  if (!parsed.ok) throw new DocumentDesignError("invalid");
  return parsed.content;
}

function validName(raw: unknown): string {
  const name = validateDesignName(raw);
  if (!name.ok) throw new DocumentDesignError("invalid");
  return name.name;
}

/** Todas las imágenes del diseño tienen que ser del consultorio (escenario "Ids combinados"). */
async function ownedAssetIds(tx: Tx, tenantId: string, content: DesignContent): Promise<string[]> {
  const ids = collectContentAssetIds(content);
  if (ids.length === 0) return ids;
  const found = await tx.documentAsset.findMany({ where: { id: { in: ids }, tenantId }, select: { id: true } });
  if (found.length !== ids.length) throw new DocumentDesignError("invalid");
  return ids;
}

async function linkAssets(tx: Tx, tenantId: string, designId: string, assetIds: string[]): Promise<void> {
  if (assetIds.length === 0) return;
  await tx.documentDesignAsset.createMany({ data: assetIds.map((assetId) => ({ designId, assetId, tenantId })) });
}

type CreateInput = {
  name: string;
  kind: "PLAN";
  origin: "BLANK" | "SYSTEM_COPY" | "DESIGN_COPY";
  sourceDesignId?: string | null;
  content: unknown;
};

async function createInTx(tx: Tx, a: DesignActor, input: CreateInput): Promise<{ id: string; name: string }> {
  const content = validContent(input.content);
  const name = validName(input.name);
  const count = await tx.documentDesign.count({ where: { tenantId: a.tenantId } });
  if (count >= DOCUMENT_DESIGN_LIMITS.maxDesignsPerTenant) throw new DocumentDesignError("design_limit");
  const assetIds = await ownedAssetIds(tx, a.tenantId, content);
  const created = await tx.documentDesign.create({
    data: {
      tenantId: a.tenantId,
      kind: input.kind,
      name,
      origin: input.origin,
      sourceDesignId: input.sourceDesignId ?? null,
      isDefault: false,
      schemaVersion: DOCUMENT_DESIGN_SCHEMA_VERSION,
      content: content as unknown as Prisma.InputJsonValue,
      createdByUserId: a.userId,
      updatedByUserId: a.userId,
    },
    select: { id: true },
  });
  await linkAssets(tx, a.tenantId, created.id, assetIds);
  return { id: created.id, name };
}

// ─── Escrituras de diseños ──────────────────────────────────────────────────────

export async function createDocumentDesign(a: DesignActor, input: CreateInput): Promise<{ id: string }> {
  const { id } = await prisma.$transaction((tx) => createInTx(tx, a, input));
  return { id };
}

/** Copia de un diseño ACTIVO del consultorio: "X (copia)", DESIGN_COPY, no predeterminado. */
export async function duplicateDocumentDesign(a: DesignActor, id: string): Promise<{ id: string; name: string }> {
  return prisma.$transaction(async (tx) => {
    const original = await tx.documentDesign.findFirst({
      where: { id, tenantId: a.tenantId, status: "ACTIVE" },
      select: { id: true, name: true, kind: true, content: true },
    });
    if (!original) throw new DocumentDesignError("not_found");
    const parsed = parseDesignContent(original.content);
    if (!parsed.ok) throw new DocumentDesignError("invalid");
    const names = await tx.documentDesign.findMany({ where: { tenantId: a.tenantId }, select: { name: true } });
    return createInTx(tx, a, {
      name: copyDesignName(original.name, names.map((n) => n.name)),
      kind: original.kind,
      origin: "DESIGN_COPY",
      sourceDesignId: original.id,
      content: parsed.content,
    });
  });
}

/** Guardado del editor con concurrencia optimista: otra revisión (o archivado) → "conflict". */
export async function saveDocumentDesign(
  a: DesignActor,
  input: { id: string; expectedRevision: number; name: string; content: unknown },
): Promise<{ revision: number }> {
  const content = validContent(input.content);
  const name = validName(input.name);
  return prisma.$transaction(async (tx) => {
    const assetIds = await ownedAssetIds(tx, a.tenantId, content);
    const res = await tx.documentDesign.updateMany({
      where: {
        id: input.id,
        tenantId: a.tenantId,
        revision: input.expectedRevision,
        status: "ACTIVE",
        content: { path: ["kind"], equals: content.kind },
      },
      data: {
        name,
        content: content as unknown as Prisma.InputJsonValue,
        schemaVersion: DOCUMENT_DESIGN_SCHEMA_VERSION,
        revision: { increment: 1 },
        updatedByUserId: a.userId,
      },
    });
    if (res.count === 0) {
      const exists = await tx.documentDesign.findFirst({ where: { id: input.id, tenantId: a.tenantId }, select: { id: true } });
      throw new DocumentDesignError(exists ? "conflict" : "not_found");
    }
    await tx.documentDesignAsset.deleteMany({ where: { designId: input.id, tenantId: a.tenantId } });
    await linkAssets(tx, a.tenantId, input.id, assetIds);
    return { revision: input.expectedRevision + 1 };
  });
}

export async function renameDocumentDesign(a: DesignActor, input: { id: string; name: string }): Promise<{ revision: number }> {
  const name = validName(input.name);
  return prisma.$transaction(async (tx) => {
    const res = await tx.documentDesign.updateMany({
      where: { id: input.id, tenantId: a.tenantId, status: "ACTIVE" },
      data: { name, revision: { increment: 1 }, updatedByUserId: a.userId },
    });
    if (res.count === 0) throw new DocumentDesignError("not_found");
    const row = await tx.documentDesign.findFirst({ where: { id: input.id, tenantId: a.tenantId }, select: { revision: true } });
    if (!row) throw new DocumentDesignError("not_found");
    return { revision: row.revision };
  });
}

/** Archivar también lo desmarca como predeterminado (los PDF nuevos salen legacy). */
export async function archiveDocumentDesign(a: DesignActor, id: string): Promise<{ wasDefault: boolean }> {
  return prisma.$transaction(async (tx) => {
    const current = await tx.documentDesign.findFirst({
      where: { id, tenantId: a.tenantId, status: "ACTIVE" },
      select: { isDefault: true },
    });
    if (!current) throw new DocumentDesignError("not_found");
    const res = await tx.documentDesign.updateMany({
      where: { id, tenantId: a.tenantId, status: "ACTIVE" },
      data: { status: "ARCHIVED", isDefault: false, archivedAt: new Date(), updatedByUserId: a.userId },
    });
    if (res.count === 0) throw new DocumentDesignError("not_found");
    return { wasDefault: current.isDefault };
  });
}

/** Restaurar no lo vuelve predeterminado (N8). Idempotente sobre uno ya activo. */
export async function restoreDocumentDesign(a: DesignActor, id: string): Promise<void> {
  const res = await prisma.documentDesign.updateMany({
    where: { id, tenantId: a.tenantId },
    data: { status: "ACTIVE", archivedAt: null, updatedByUserId: a.userId },
  });
  if (res.count === 0) throw new DocumentDesignError("not_found");
}

async function setDefaultOnce(a: DesignActor, id: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const target = await tx.documentDesign.findFirst({
      where: { id, tenantId: a.tenantId, status: "ACTIVE" },
      select: { kind: true, content: true },
    });
    if (!target) throw new DocumentDesignError("not_found");
    const parsed = parseDesignContent(target.content);
    if (parsed.ok && isFreeDesign(parsed.content)) throw new DocumentDesignError("invalid");
    await tx.documentDesign.updateMany({
      where: { tenantId: a.tenantId, kind: target.kind, isDefault: true, NOT: { id } },
      data: { isDefault: false },
    });
    const res = await tx.documentDesign.updateMany({
      where: { id, tenantId: a.tenantId, status: "ACTIVE" },
      data: { isDefault: true },
    });
    if (res.count === 0) throw new DocumentDesignError("not_found");
  });
}

/** Un solo predeterminado por (consultorio, tipo): el índice parcial lo garantiza; ante P2002, un reintento. */
export async function setDefaultDocumentDesign(a: DesignActor, id: string): Promise<void> {
  try {
    await setDefaultOnce(a, id);
  } catch (err) {
    if (errorCode(err) !== "P2002") throw err;
    await setDefaultOnce(a, id);
  }
}

// ─── Imágenes ───────────────────────────────────────────────────────────────────

/** Imagen ya normalizada (media/design-image.ts). La misma imagen dos veces se reusa (sha256). */
export async function createDocumentAsset(
  a: DesignActor,
  input: { data: Buffer; mimeType: "image/png" | "image/jpeg"; width: number; height: number },
): Promise<{ id: string; width: number; height: number; reused: boolean }> {
  const sha256 = createHash("sha256").update(input.data).digest("hex");
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`document-asset:${a.tenantId}`}))`;
    const existing = await tx.documentAsset.findFirst({
      where: { tenantId: a.tenantId, sha256 },
      select: { id: true, width: true, height: true },
    });
    if (existing) return { ...existing, reused: true };
    const count = await tx.documentAsset.count({ where: { tenantId: a.tenantId } });
    if (count >= DOCUMENT_DESIGN_LIMITS.maxAssetsPerTenant) throw new DocumentDesignError("asset_quota");
    const created = await tx.documentAsset.create({
      data: {
        tenantId: a.tenantId,
        data: input.data,
        mimeType: input.mimeType,
        byteSize: input.data.length,
        width: input.width,
        height: input.height,
        sha256,
        createdByUserId: a.userId,
      },
      select: { id: true, width: true, height: true },
    });
    return { ...created, reused: false };
  });
}

export function listDocumentAssets(
  t: TenantRef,
): Promise<{ id: string; width: number; height: number; byteSize: number; createdAt: Date }[]> {
  return prisma.documentAsset.findMany({
    where: { tenantId: t.tenantId },
    orderBy: { createdAt: "desc" },
    select: { id: true, width: true, height: true, byteSize: true, createdAt: true },
  });
}

export async function getDocumentAssetBytes(t: TenantRef, id: string): Promise<{ data: Buffer; mimeType: string } | null> {
  const row = await prisma.documentAsset.findFirst({ where: { id, tenantId: t.tenantId }, select: { data: true, mimeType: true } });
  return row ? { data: Buffer.from(row.data), mimeType: row.mimeType } : null;
}

/** Solo las del consultorio; un id ajeno o inexistente no aparece en el Map. */
export async function getDocumentAssetsForRender(
  t: TenantRef,
  ids: readonly string[],
): Promise<Map<string, { data: Buffer; mimeType: string; width: number; height: number }>> {
  const map = new Map<string, { data: Buffer; mimeType: string; width: number; height: number }>();
  if (ids.length === 0) return map;
  const rows = await prisma.documentAsset.findMany({
    where: { id: { in: [...ids] }, tenantId: t.tenantId },
    select: { id: true, data: true, mimeType: true, width: true, height: true },
  });
  for (const r of rows) map.set(r.id, { data: Buffer.from(r.data), mimeType: r.mimeType, width: r.width, height: r.height });
  return map;
}

/** Una imagen en uso por algún diseño (activo o archivado) no se borra (FK Restrict → "asset_in_use"). */
export async function deleteDocumentAsset(t: TenantRef, id: string): Promise<void> {
  let count: number;
  try {
    ({ count } = await prisma.documentAsset.deleteMany({ where: { id, tenantId: t.tenantId } }));
  } catch (err) {
    if (errorCode(err) === "P2003") throw new DocumentDesignError("asset_in_use");
    throw err;
  }
  if (count === 0) throw new DocumentDesignError("not_found");
}
