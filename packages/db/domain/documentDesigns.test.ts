// HU-032a (SDD 13.2): diseños e imágenes acotados al consultorio (Prisma mockeado).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CLASSIC_PLAN_DESIGN, blankFreeDesign, blankPlanDesign } from "@nutri-bot/core/document-design";

const db = vi.hoisted(() => ({
  documentDesign: {
    findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), updateMany: vi.fn(),
  },
  documentAsset: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  documentDesignAsset: { createMany: vi.fn(), deleteMany: vi.fn() },
  $transaction: vi.fn(),
  $executeRaw: vi.fn(),
}));
vi.mock("../index", () => ({ prisma: db }));

import {
  DocumentDesignError,
  archiveDocumentDesign,
  createDocumentAsset,
  createDocumentDesign,
  deleteDocumentAsset,
  duplicateDocumentDesign,
  getDefaultDocumentDesign,
  getDocumentAssetBytes,
  getDocumentAssetsForRender,
  getDocumentDesign,
  listDocumentAssets,
  listDocumentDesigns,
  renameDocumentDesign,
  restoreDocumentDesign,
  saveDocumentDesign,
  setDefaultDocumentDesign,
} from "./documentDesigns";

const A = { tenantId: "tenant-a", userId: "user-a" };
const ASSET_A = "ckasset0000000000000000a";
const withImage = () => {
  const d = blankPlanDesign();
  d.body.blocks.push({ id: "body-image1", type: "image", assetId: ASSET_A, widthPct: 50, align: "center", marginTopPt: 0 });
  return d;
};
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (err) {
    return err instanceof DocumentDesignError ? err.code : `other:${String(err)}`;
  }
};
const row = (over: Record<string, unknown> = {}) => ({
  id: "d1", name: "Plan verde", status: "ACTIVE", isDefault: false, revision: 1, origin: "BLANK",
  updatedAt: new Date("2026-11-27T00:00:00Z"), content: structuredClone(CLASSIC_PLAN_DESIGN), ...over,
});

beforeEach(() => {
  vi.resetAllMocks();
  db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(db));
  db.documentDesign.count.mockResolvedValue(0);
  db.documentDesign.create.mockResolvedValue({ id: "new-1" });
  db.documentAsset.findMany.mockResolvedValue([]);
});

describe("lecturas", () => {
  it("todas filtran por tenantId; contenido inválido → content null + contentError", async () => {
    db.documentDesign.findMany.mockResolvedValue([row(), row({ id: "d2", content: { schemaVersion: 1, kind: "PLAN" } })]);
    db.documentDesign.findFirst.mockResolvedValue(null);
    const list = await listDocumentDesigns(A, { kind: "PLAN", status: "ACTIVE" });
    expect(db.documentDesign.findMany.mock.calls[0]![0].where).toEqual({ tenantId: "tenant-a", kind: "PLAN", status: "ACTIVE" });
    expect(db.documentDesign.findMany.mock.calls[0]![0].orderBy).toEqual([{ isDefault: "desc" }, { updatedAt: "desc" }]);
    expect(list[0]!.content).toEqual(CLASSIC_PLAN_DESIGN);
    expect(list[1]!.content).toBeNull();
    expect("contentError" in list[0]!).toBe(false);

    await expect(getDocumentDesign(A, "d-of-b")).resolves.toBeNull();
    expect(db.documentDesign.findFirst.mock.calls[0]![0].where).toEqual({ id: "d-of-b", tenantId: "tenant-a" });
    db.documentDesign.findFirst.mockResolvedValueOnce(row({ content: { x: 1 } }));
    const rec = await getDocumentDesign(A, "d1");
    expect(rec?.content).toBeNull();
    expect(rec?.contentError).toMatchObject({ ok: false, reason: "unsupported_version" });

    await getDefaultDocumentDesign(A, "PLAN");
    expect(db.documentDesign.findFirst.mock.calls.at(-1)![0].where).toEqual({
      tenantId: "tenant-a", kind: "PLAN", isDefault: true, status: "ACTIVE",
    });
  });

  it("imágenes: lista, bytes y render filtran por tenantId; ids ajenos no aparecen", async () => {
    db.documentAsset.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
      { id: ASSET_A, data: Buffer.from("x"), mimeType: "image/png", width: 1, height: 1 },
    ]);
    db.documentAsset.findFirst.mockResolvedValue(null);
    await listDocumentAssets(A);
    await expect(getDocumentAssetBytes(A, "asset-b")).resolves.toBeNull();
    const map = await getDocumentAssetsForRender(A, [ASSET_A, "asset-of-b"]);
    expect(db.documentAsset.findMany.mock.calls[0]![0].where).toEqual({ tenantId: "tenant-a" });
    expect(db.documentAsset.findFirst.mock.calls[0]![0].where).toEqual({ id: "asset-b", tenantId: "tenant-a" });
    expect(db.documentAsset.findMany.mock.calls[1]![0].where).toEqual({ id: { in: [ASSET_A, "asset-of-b"] }, tenantId: "tenant-a" });
    expect([...map.keys()]).toEqual([ASSET_A]);
    await expect(getDocumentAssetsForRender(A, [])).resolves.toEqual(new Map());
    expect(db.documentAsset.findMany).toHaveBeenCalledTimes(2);
  });
});

describe("crear y duplicar", () => {
  it("crea con la versión vigente, auditoría del actor y los vínculos de imagen del consultorio", async () => {
    db.documentAsset.findMany.mockResolvedValue([{ id: ASSET_A }]);
    await expect(
      createDocumentDesign(A, { name: "  Plan verde ", kind: "PLAN", origin: "BLANK", content: withImage() }),
    ).resolves.toEqual({ id: "new-1" });
    expect(db.documentDesign.count.mock.calls[0]![0].where).toEqual({ tenantId: "tenant-a" });
    expect(db.documentAsset.findMany.mock.calls[0]![0].where).toEqual({ id: { in: [ASSET_A] }, tenantId: "tenant-a" });
    expect(db.documentDesign.create.mock.calls[0]![0].data).toMatchObject({
      tenantId: "tenant-a", name: "Plan verde", schemaVersion: 1, origin: "BLANK", isDefault: false,
      createdByUserId: "user-a", updatedByUserId: "user-a", sourceDesignId: null,
    });
    expect(db.documentDesignAsset.createMany.mock.calls[0]![0].data).toEqual([{ designId: "new-1", assetId: ASSET_A, tenantId: "tenant-a" }]);
  });

  it("imagen de otro consultorio → invalid sin escribir", async () => {
    db.documentAsset.findMany.mockResolvedValue([]);
    expect(await code(createDocumentDesign(A, { name: "X", kind: "PLAN", origin: "BLANK", content: withImage() }))).toBe("invalid");
    expect(db.documentDesign.create).not.toHaveBeenCalled();
    expect(db.documentDesignAsset.createMany).not.toHaveBeenCalled();
  });

  it("contenido o nombre inválido → invalid; tope de 100 → design_limit", async () => {
    expect(await code(createDocumentDesign(A, { name: "X", kind: "PLAN", origin: "BLANK", content: { schemaVersion: 1 } }))).toBe("invalid");
    expect(await code(createDocumentDesign(A, { name: " ", kind: "PLAN", origin: "BLANK", content: blankPlanDesign() }))).toBe("invalid");
    db.documentDesign.count.mockResolvedValue(100);
    expect(await code(createDocumentDesign(A, { name: "X", kind: "PLAN", origin: "BLANK", content: blankPlanDesign() }))).toBe("design_limit");
    expect(db.documentDesign.create).not.toHaveBeenCalled();
  });

  it("duplicar: lee el original del consultorio, nombre '(copia)', DESIGN_COPY y sourceDesignId", async () => {
    db.documentDesign.findFirst.mockResolvedValue({ id: "d1", name: "Plan verde", kind: "PLAN", content: blankPlanDesign() });
    db.documentDesign.findMany.mockResolvedValue([{ name: "Plan verde" }, { name: "Plan verde (copia)" }]);
    await expect(duplicateDocumentDesign(A, "d1")).resolves.toEqual({ id: "new-1", name: "Plan verde (copia 2)" });
    expect(db.documentDesign.findFirst.mock.calls[0]![0].where).toEqual({ id: "d1", tenantId: "tenant-a", status: "ACTIVE" });
    expect(db.documentDesign.findMany.mock.calls[0]![0].where).toEqual({ tenantId: "tenant-a" });
    expect(db.documentDesign.create.mock.calls[0]![0].data).toMatchObject({ origin: "DESIGN_COPY", sourceDesignId: "d1", isDefault: false });
  });

  it("duplicar uno ajeno → not_found", async () => {
    db.documentDesign.findFirst.mockResolvedValue(null);
    expect(await code(duplicateDocumentDesign(A, "d-of-b"))).toBe("not_found");
    expect(db.documentDesign.create).not.toHaveBeenCalled();
  });
});

describe("guardar", () => {
  const save = (content: unknown = blankPlanDesign()) =>
    saveDocumentDesign(A, { id: "d1", expectedRevision: 3, name: "Plan verde", content });

  it("updateMany por (id, tenant, revisión, ACTIVE), sube la revisión y reescribe los vínculos", async () => {
    db.documentDesign.updateMany.mockResolvedValue({ count: 1 });
    db.documentAsset.findMany.mockResolvedValue([{ id: ASSET_A }]);
    await expect(save(withImage())).resolves.toEqual({ revision: 4 });
    const call = db.documentDesign.updateMany.mock.calls[0]![0];
    expect(call.where).toEqual({ id: "d1", tenantId: "tenant-a", revision: 3, status: "ACTIVE", content: { path: ["kind"], equals: "PLAN" } });
    expect(call.data).toMatchObject({ name: "Plan verde", schemaVersion: 1, revision: { increment: 1 }, updatedByUserId: "user-a" });
    expect(db.documentDesignAsset.deleteMany.mock.calls[0]![0].where).toEqual({ designId: "d1", tenantId: "tenant-a" });
    expect(db.documentDesignAsset.createMany.mock.calls[0]![0].data).toEqual([{ designId: "d1", assetId: ASSET_A, tenantId: "tenant-a" }]);
  });

  it("count 0 con fila → conflict; sin fila → not_found", async () => {
    db.documentDesign.updateMany.mockResolvedValue({ count: 0 });
    db.documentDesign.findFirst.mockResolvedValueOnce({ id: "d1" }).mockResolvedValueOnce(null);
    expect(await code(save())).toBe("conflict");
    expect(await code(save())).toBe("not_found");
    expect(db.documentDesign.findFirst.mock.calls[0]![0].where).toEqual({ id: "d1", tenantId: "tenant-a" });
    expect(db.documentDesignAsset.deleteMany).not.toHaveBeenCalled();
  });

  it("contenido inválido → invalid sin llamar a updateMany; asset ajeno → invalid sin escribir", async () => {
    expect(await code(save({ ...blankPlanDesign(), extra: 1 }))).toBe("invalid");
    db.documentAsset.findMany.mockResolvedValue([]);
    expect(await code(save(withImage()))).toBe("invalid");
    expect(db.documentDesign.updateMany).not.toHaveBeenCalled();
  });
});

describe("renombrar, archivar, restaurar, predeterminado", () => {
  it("rename sube la revisión; ajeno → not_found", async () => {
    db.documentDesign.updateMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 });
    db.documentDesign.findFirst.mockResolvedValue({ revision: 5 });
    await expect(renameDocumentDesign(A, { id: "d1", name: "Nuevo" })).resolves.toEqual({ revision: 5 });
    expect(db.documentDesign.updateMany.mock.calls[0]![0]).toMatchObject({
      where: { id: "d1", tenantId: "tenant-a", status: "ACTIVE" },
      data: { name: "Nuevo", revision: { increment: 1 } },
    });
    expect(await code(renameDocumentDesign(A, { id: "d-of-b", name: "Nuevo" }))).toBe("not_found");
    expect(await code(renameDocumentDesign(A, { id: "d1", name: "x".repeat(81) }))).toBe("invalid");
  });

  it("archive devuelve wasDefault y escribe isDefault: false; restore no toca isDefault", async () => {
    db.documentDesign.findFirst.mockResolvedValue({ isDefault: true });
    db.documentDesign.updateMany.mockResolvedValue({ count: 1 });
    await expect(archiveDocumentDesign(A, "d1")).resolves.toEqual({ wasDefault: true });
    const archive = db.documentDesign.updateMany.mock.calls[0]![0];
    expect(archive.where).toEqual({ id: "d1", tenantId: "tenant-a", status: "ACTIVE" });
    expect(archive.data).toMatchObject({ status: "ARCHIVED", isDefault: false });
    expect(archive.data.archivedAt).toBeInstanceOf(Date);
    expect(archive.data).not.toHaveProperty("revision");

    await restoreDocumentDesign(A, "d1");
    const restore = db.documentDesign.updateMany.mock.calls[1]![0];
    expect(restore.where).toEqual({ id: "d1", tenantId: "tenant-a" });
    expect(restore.data).toEqual({ status: "ACTIVE", archivedAt: null, updatedByUserId: "user-a" });

    db.documentDesign.findFirst.mockResolvedValue(null);
    expect(await code(archiveDocumentDesign(A, "d-of-b"))).toBe("not_found");
    db.documentDesign.updateMany.mockResolvedValue({ count: 0 });
    expect(await code(restoreDocumentDesign(A, "d-of-b"))).toBe("not_found");
  });

  it("setDefault desmarca los otros en la misma transacción", async () => {
    db.documentDesign.findFirst.mockResolvedValue({ kind: "PLAN", content: CLASSIC_PLAN_DESIGN });
    db.documentDesign.updateMany.mockResolvedValue({ count: 1 });
    await setDefaultDocumentDesign(A, "d1");
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.documentDesign.updateMany.mock.calls[0]![0]).toEqual({
      where: { tenantId: "tenant-a", kind: "PLAN", isDefault: true, NOT: { id: "d1" } },
      data: { isDefault: false },
    });
    expect(db.documentDesign.updateMany.mock.calls[1]![0]).toEqual({
      where: { id: "d1", tenantId: "tenant-a", status: "ACTIVE" },
      data: { isDefault: true },
    });
  });

  it("setDefault reintenta una vez ante P2002 y propaga el segundo", async () => {
    db.documentDesign.findFirst.mockResolvedValue({ kind: "PLAN", content: CLASSIC_PLAN_DESIGN });
    const p2002 = Object.assign(new Error("unique"), { code: "P2002" });
    db.$transaction.mockRejectedValueOnce(p2002).mockImplementationOnce((fn: (tx: unknown) => unknown) => fn(db));
    db.documentDesign.updateMany.mockResolvedValue({ count: 1 });
    await setDefaultDocumentDesign(A, "d1");
    expect(db.$transaction).toHaveBeenCalledTimes(2);
    db.$transaction.mockRejectedValueOnce(p2002).mockRejectedValueOnce(p2002);
    await expect(setDefaultDocumentDesign(A, "d1")).rejects.toBe(p2002);
  });

  it("un lienzo libre no puede ser el predeterminado, y guardar no convierte un diseño de plan en uno libre", async () => {
    db.documentDesign.findFirst.mockResolvedValue({ kind: "PLAN", content: blankFreeDesign() });
    expect(await code(setDefaultDocumentDesign(A, "d1"))).toBe("invalid");
    expect(db.documentDesign.updateMany).not.toHaveBeenCalled();

    db.documentDesign.updateMany.mockResolvedValue({ count: 0 });
    expect(await code(saveDocumentDesign(A, { id: "d1", expectedRevision: 1, name: "X", content: blankFreeDesign() }))).toBe("conflict");
    expect(db.documentDesign.updateMany.mock.calls[0]![0].where.content).toEqual({ path: ["kind"], equals: "FREE" });
  });

  it("setDefault de uno archivado o ajeno → not_found", async () => {
    db.documentDesign.findFirst.mockResolvedValue(null);
    expect(await code(setDefaultDocumentDesign(A, "d-of-b"))).toBe("not_found");
    expect(db.documentDesign.updateMany).not.toHaveBeenCalled();
  });
});

describe("imágenes: alta y borrado", () => {
  const img = { data: Buffer.from("png-bytes"), mimeType: "image/png" as const, width: 10, height: 20 };

  it("toma el lock del consultorio y reusa la misma imagen (sha256)", async () => {
    db.documentAsset.findFirst.mockResolvedValue({ id: "asset-1", width: 10, height: 20 });
    await expect(createDocumentAsset(A, img)).resolves.toEqual({ id: "asset-1", width: 10, height: 20, reused: true });
    const lock = db.$executeRaw.mock.calls[0]!;
    expect((lock[0] as TemplateStringsArray).join("?")).toContain("pg_advisory_xact_lock(hashtext(");
    expect(lock[1]).toBe("document-asset:tenant-a");
    const where = db.documentAsset.findFirst.mock.calls[0]![0].where;
    expect(where.tenantId).toBe("tenant-a");
    expect(where.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(db.documentAsset.create).not.toHaveBeenCalled();
  });

  it("cuota de 30 → asset_quota; si no, crea con byteSize = data.length", async () => {
    db.documentAsset.findFirst.mockResolvedValue(null);
    db.documentAsset.count.mockResolvedValueOnce(30).mockResolvedValueOnce(29);
    expect(await code(createDocumentAsset(A, img))).toBe("asset_quota");
    db.documentAsset.create.mockResolvedValue({ id: "asset-2", width: 10, height: 20 });
    await expect(createDocumentAsset(A, img)).resolves.toEqual({ id: "asset-2", width: 10, height: 20, reused: false });
    expect(db.documentAsset.create.mock.calls[0]![0].data).toMatchObject({
      tenantId: "tenant-a", byteSize: img.data.length, mimeType: "image/png", createdByUserId: "user-a",
    });
  });

  it("borrar: P2003 → asset_in_use; count 0 → not_found; filtra por tenantId", async () => {
    db.documentAsset.deleteMany.mockRejectedValueOnce(Object.assign(new Error("fk"), { code: "P2003" }));
    expect(await code(deleteDocumentAsset(A, "asset-1"))).toBe("asset_in_use");
    db.documentAsset.deleteMany.mockResolvedValueOnce({ count: 0 });
    expect(await code(deleteDocumentAsset(A, "asset-of-b"))).toBe("not_found");
    expect(db.documentAsset.deleteMany.mock.calls[1]![0].where).toEqual({ id: "asset-of-b", tenantId: "tenant-a" });
  });
});
