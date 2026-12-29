// HU-032a-2 (SDD 8.2, 13.4): server actions de "Diseños de PDF". Dominio, render y sesión mockeados.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NUMA_PLAN_DESIGN, DESIGN_TEXT, blankFreeDesign, blankPlanDesign, type DocumentDesignV1, type FreeDesign } from "@nutri-bot/core/document-design";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  listDocumentDesigns: vi.fn(),
  getDocumentDesign: vi.fn(),
  createDocumentDesign: vi.fn(),
  duplicateDocumentDesign: vi.fn(),
  saveDocumentDesign: vi.fn(),
  renameDocumentDesign: vi.fn(),
  archiveDocumentDesign: vi.fn(),
  restoreDocumentDesign: vi.fn(),
  setDefaultDocumentDesign: vi.fn(),
  createDocumentAsset: vi.fn(),
  deleteDocumentAsset: vi.fn(),
  getDocumentAssetsForRender: vi.fn(),
  normalizeDesignImage: vi.fn(),
  recipePhotoToDesignImage: vi.fn(),
  getRecipePreview: vi.fn(),
  getPhotoBytes: vi.fn(),
  loadDesignBranding: vi.fn(),
  renderDesignedPlanPdf: vi.fn(),
  renderFreeDesignPdf: vi.fn(),
  runPdfRender: vi.fn(),
  revalidate: vi.fn(),
  getPlan: vi.fn(),
  getTemplate: vi.fn(),
  patientAccess: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }));
vi.mock("@/lib/tenant-context", () => {
  class TenantAccessError extends Error {}
  return {
    TenantAccessError,
    requireTenantContext: async (...args: unknown[]) => {
      const ctx = await mocks.access(...args);
      if (!ctx) throw new TenantAccessError("tenant_access:no_context");
      return ctx;
    },
  };
});
vi.mock("@nutri-bot/db/domain/documentDesigns", () => {
  class DocumentDesignError extends Error {
    constructor(readonly code: string) {
      super(`document_design:${code}`);
    }
  }
  const { access: _a, revalidate: _r, normalizeDesignImage: _n, recipePhotoToDesignImage: _rp, getRecipePreview: _gr, getPhotoBytes: _gp, loadDesignBranding: _l, renderDesignedPlanPdf: _p, renderFreeDesignPdf: _f, runPdfRender: _q, getPlan: _g, getTemplate: _t, patientAccess: _pa, ...domain } = mocks;
  return { DocumentDesignError, ...domain };
});
vi.mock("@nutri-bot/db/media/design-image", () => {
  class InvalidDesignImageError extends Error {}
  return { InvalidDesignImageError, normalizeDesignImage: mocks.normalizeDesignImage, recipePhotoToDesignImage: mocks.recipePhotoToDesignImage };
});
// La vista previa nunca lee planes ni pacientes: si algo los tocara, estos espías lo registran.
vi.mock("@nutri-bot/db/domain", () => ({
  getPlan: mocks.getPlan,
  getTemplate: mocks.getTemplate,
  getRecipePreview: mocks.getRecipePreview,
  recipesForTenant: (tenantId: string) => ({ getPhotoBytes: (...args: unknown[]) => mocks.getPhotoBytes(tenantId, ...args) }),
}));
vi.mock("@nutri-bot/db", () => ({ prisma: new Proxy({}, { get: (_t, key) => (mocks.patientAccess(key), {}) }) }));
vi.mock("@/lib/document-design/design-branding", () => ({ loadDesignBranding: mocks.loadDesignBranding }));
vi.mock("@/lib/document-design/render-plan-design", () => ({ renderDesignedPlanPdf: mocks.renderDesignedPlanPdf }));
vi.mock("@/lib/free-design/free-pdf", () => ({ renderFreeDesignPdf: mocks.renderFreeDesignPdf }));
vi.mock("@/lib/pdf-render-queue", () => {
  class PdfRenderBusyError extends Error {}
  return { PdfRenderBusyError, runPdfRender: mocks.runPdfRender };
});

import { DocumentDesignError } from "@nutri-bot/db/domain/documentDesigns";
import { InvalidDesignImageError } from "@nutri-bot/db/media/design-image";
import { PdfRenderBusyError } from "@/lib/pdf-render-queue";
import { SAMPLE_PLAN_INPUT } from "@/lib/document-design/sample-plan";
import * as actions from "./actions";

const CTX = { userId: "user-1", tenantId: "tenant-a", agendaId: "agenda", professionalId: 1, access: { kind: "member", role: "STAFF" } };
const ASSET = "ckasset0000000000000000a";
const derr = (code: string) => new (DocumentDesignError as unknown as new (c: string) => Error)(code);

function withImage(): DocumentDesignV1 {
  const d = blankPlanDesign();
  d.body.blocks.push({ id: "body-image1", type: "image", assetId: ASSET, widthPct: 50, align: "center", marginTopPt: 0 });
  return d;
}

/** PNG mínimo: firma + IHDR con ancho y alto. */
function png(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}
function form(bytes: Uint8Array, name = "x.png", type = "image/png") {
  const f = new FormData();
  f.set("file", new File([new Uint8Array(bytes)], name, { type }));
  f.set("tenantId", "tenant-b");
  return f;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue(CTX);
  mocks.listDocumentDesigns.mockResolvedValue([]);
  mocks.createDocumentDesign.mockResolvedValue({ id: "new-design" });
  mocks.runPdfRender.mockImplementation((job: () => Promise<unknown>) => job());
  mocks.renderDesignedPlanPdf.mockResolvedValue(Buffer.from("%PDF-1.4 fake"));
  mocks.loadDesignBranding.mockResolvedValue({ branding: true });
  mocks.getDocumentAssetsForRender.mockResolvedValue(new Map());
});

describe("sesión y consultorio", () => {
  const writes: [string, () => Promise<unknown>][] = [
    ["create", () => actions.createDocumentDesignAction({ name: "Plan verde", start: "blank" })],
    ["duplicateClassic", () => actions.duplicateClassicAction()],
    ["duplicate", () => actions.duplicateDocumentDesignAction("d1")],
    ["rename", () => actions.renameDocumentDesignAction({ id: "d1", name: "Otro" })],
    ["archive", () => actions.archiveDocumentDesignAction("d1")],
    ["restore", () => actions.restoreDocumentDesignAction("d1")],
    ["setDefault", () => actions.setDefaultDocumentDesignAction("d1")],
    ["save", () => actions.saveDocumentDesignAction({ id: "d1", expectedRevision: 1, name: "X", content: blankPlanDesign() })],
    ["saveAsCopy", () => actions.saveDocumentDesignAsCopyAction({ sourceId: "d1", name: "X", content: blankPlanDesign() })],
    ["upload", () => actions.uploadDocumentAssetAction(form(png(10, 10)))],
    ["recipe", () => actions.loadDesignRecipeAction("r1")],
    ["deleteAsset", () => actions.deleteDocumentAssetAction("a1")],
  ];

  it.each(writes)("%s asks for a write context", async (_name, invoke) => {
    mocks.getDocumentDesign.mockResolvedValue({ id: "d1", name: "X" });
    mocks.normalizeDesignImage.mockResolvedValue({ data: Buffer.from("n"), mimeType: "image/png", width: 10, height: 10 });
    mocks.createDocumentAsset.mockResolvedValue({ id: ASSET, width: 10, height: 10, reused: false });
    await invoke();
    expect(mocks.access).toHaveBeenCalledWith("write");
  });

  it("preview asks for a read context", async () => {
    await actions.previewDocumentDesignAction({ system: "classic" });
    expect(mocks.access).toHaveBeenCalledWith("read");
  });

  it.each(writes)("%s without context touches nothing", async (_name, invoke) => {
    mocks.access.mockResolvedValue(null);
    const res = (await invoke()) as { ok: boolean };
    expect(res.ok).toBe(false);
    for (const [name, mock] of Object.entries(mocks)) if (name !== "access") expect(mock).not.toHaveBeenCalled();
  });

  it("a tenantId in the body is ignored: the domain receives the session context", async () => {
    await actions.createDocumentDesignAction({ name: "Plan verde", start: "blank", tenantId: "tenant-b" } as never);
    expect(mocks.createDocumentDesign).toHaveBeenCalledWith(CTX, expect.objectContaining({ name: "Plan verde" }));
    await actions.renameDocumentDesignAction({ id: "d1", name: "Otro", tenantId: "tenant-b" } as never);
    expect(mocks.renameDocumentDesign).toHaveBeenCalledWith(CTX, { id: "d1", name: "Otro" });
    await actions.saveDocumentDesignAction({ id: "d1", expectedRevision: 2, name: "X", content: blankPlanDesign(), tenantId: "tenant-b" } as never);
    expect(mocks.saveDocumentDesign).toHaveBeenCalledWith(CTX, { id: "d1", expectedRevision: 2, name: "X", content: blankPlanDesign() });
  });
});

describe("crear y duplicar", () => {
  it("blank → blankPlanDesign with origin BLANK", async () => {
    expect(await actions.createDocumentDesignAction({ name: " Plan verde ", start: "blank" })).toEqual({ ok: true, id: "new-design" });
    expect(mocks.createDocumentDesign).toHaveBeenCalledWith(CTX, {
      name: "Plan verde", kind: "PLAN", origin: "BLANK", sourceDesignId: null, content: blankPlanDesign(),
    });
    expect(mocks.revalidate).toHaveBeenCalledWith("/plantillas/disenos");
  });

  it("free → blank free canvas with origin BLANK", async () => {
    mocks.createDocumentDesign.mockResolvedValue({ id: "d1" });
    await actions.createDocumentDesignAction({ name: "Ficha", start: "free" });
    expect(mocks.createDocumentDesign).toHaveBeenCalledWith(CTX, expect.objectContaining({ content: blankFreeDesign(), origin: "BLANK" }));
  });

  it("classic → copy of the Numa design with origin SYSTEM_COPY", async () => {
    await actions.createDocumentDesignAction({ name: "Plan verde", start: "classic" });
    expect(mocks.createDocumentDesign).toHaveBeenCalledWith(CTX, expect.objectContaining({ origin: "SYSTEM_COPY", content: NUMA_PLAN_DESIGN }));
  });

  it.each(["", "   ", "x".repeat(81)])("invalid name %j → nameInvalid without calling the domain", async (name) => {
    expect(await actions.createDocumentDesignAction({ name, start: "blank" })).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.nameInvalid });
    expect(await actions.renameDocumentDesignAction({ id: "d1", name })).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.nameInvalid });
    expect(mocks.createDocumentDesign).not.toHaveBeenCalled();
    expect(mocks.renameDocumentDesign).not.toHaveBeenCalled();
  });

  it("duplicate the Numa design names it with copyDesignName over all the tenant's designs", async () => {
    mocks.listDocumentDesigns.mockImplementation(async (_t, q) => (q.status === "ACTIVE" ? [{ name: "Numa (copia)" }] : []));
    expect(await actions.duplicateClassicAction()).toEqual({ ok: true, id: "new-design" });
    expect(mocks.listDocumentDesigns).toHaveBeenCalledWith(CTX, { kind: "PLAN", status: "ACTIVE" });
    expect(mocks.listDocumentDesigns).toHaveBeenCalledWith(CTX, { kind: "PLAN", status: "ARCHIVED" });
    expect(mocks.createDocumentDesign).toHaveBeenCalledWith(CTX, expect.objectContaining({ name: "Numa (copia 2)", origin: "SYSTEM_COPY" }));
  });

  it("design limit → designLimit", async () => {
    mocks.createDocumentDesign.mockRejectedValue(derr("design_limit"));
    expect(await actions.createDocumentDesignAction({ name: "X", start: "blank" })).toEqual({ ok: false, code: "limit", error: DESIGN_TEXT.designLimit });
  });

  it("duplicate passes ctx and the id", async () => {
    mocks.duplicateDocumentDesign.mockResolvedValue({ id: "copy", name: "X (copia)" });
    expect(await actions.duplicateDocumentDesignAction("d1")).toEqual({ ok: true, id: "copy" });
    expect(mocks.duplicateDocumentDesign).toHaveBeenCalledWith(CTX, "d1");
  });
});

describe("not_found es idéntico para inexistente y ajeno", () => {
  const cases: [string, () => Promise<unknown>, keyof typeof mocks][] = [
    ["duplicate", () => actions.duplicateDocumentDesignAction("x"), "duplicateDocumentDesign"],
    ["rename", () => actions.renameDocumentDesignAction({ id: "x", name: "Y" }), "renameDocumentDesign"],
    ["archive", () => actions.archiveDocumentDesignAction("x"), "archiveDocumentDesign"],
    ["restore", () => actions.restoreDocumentDesignAction("x"), "restoreDocumentDesign"],
    ["setDefault", () => actions.setDefaultDocumentDesignAction("x"), "setDefaultDocumentDesign"],
    ["save", () => actions.saveDocumentDesignAction({ id: "x", expectedRevision: 1, name: "Y", content: blankPlanDesign() }), "saveDocumentDesign"],
    ["deleteAsset", () => actions.deleteDocumentAssetAction("x"), "deleteDocumentAsset"],
  ];
  it("every action answers the same not_found result", async () => {
    const results = [];
    for (const [, invoke, mock] of cases) {
      mocks[mock].mockRejectedValue(derr("not_found"));
      results.push(await invoke());
    }
    expect(results[0]).toEqual({ ok: false, code: "not_found", error: expect.any(String) });
    for (const r of results) expect(r).toEqual(results[0]);
  });

  it("saveAsCopy of a source that is not in the tenant → not_found without creating", async () => {
    mocks.getDocumentDesign.mockResolvedValue(null);
    expect(await actions.saveDocumentDesignAsCopyAction({ sourceId: "foreign", name: "X", content: blankPlanDesign() })).toMatchObject({ ok: false, code: "not_found" });
    expect(mocks.getDocumentDesign).toHaveBeenCalledWith(CTX, "foreign");
    expect(mocks.createDocumentDesign).not.toHaveBeenCalled();
  });
});

describe("guardar", () => {
  it("ok returns the new revision", async () => {
    mocks.saveDocumentDesign.mockResolvedValue({ revision: 5 });
    expect(await actions.saveDocumentDesignAction({ id: "d1", expectedRevision: 4, name: "X", content: blankPlanDesign() })).toEqual({ ok: true, revision: 5 });
  });

  it("conflict → conflict text", async () => {
    mocks.saveDocumentDesign.mockRejectedValue(derr("conflict"));
    expect(await actions.saveDocumentDesignAction({ id: "d1", expectedRevision: 4, name: "X", content: blankPlanDesign() })).toEqual({ ok: false, code: "conflict", error: DESIGN_TEXT.conflict });
  });

  it.each([
    ["unknown prop", { ...blankPlanDesign(), onClick: "x" }],
    ["src in a block", (() => { const d = withImage(); (d.body.blocks[0] as Record<string, unknown>).src = "https://evil.test/x.png"; return d; })()],
    ["version 2", { ...blankPlanDesign(), schemaVersion: 2 }],
  ])("invalid content (%s) → invalidContent without calling the domain", async (_n, content) => {
    expect(await actions.saveDocumentDesignAction({ id: "d1", expectedRevision: 1, name: "X", content })).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.invalidContent });
    expect(mocks.saveDocumentDesign).not.toHaveBeenCalled();
  });

  it("an unexpected failure → saveFailed", async () => {
    mocks.saveDocumentDesign.mockRejectedValue(new Error("db down"));
    expect(await actions.saveDocumentDesignAction({ id: "d1", expectedRevision: 1, name: "X", content: blankPlanDesign() })).toEqual({ ok: false, code: "error", error: DESIGN_TEXT.saveFailed });
  });

  it("save as copy uses copyDesignName and DESIGN_COPY", async () => {
    mocks.getDocumentDesign.mockResolvedValue({ id: "d1", name: "Plan verde" });
    mocks.listDocumentDesigns.mockImplementation(async (_t, q) => (q.status === "ACTIVE" ? [{ name: "Plan verde" }] : []));
    expect(await actions.saveDocumentDesignAsCopyAction({ sourceId: "d1", name: "Plan verde", content: blankPlanDesign() })).toEqual({ ok: true, id: "new-design" });
    expect(mocks.createDocumentDesign).toHaveBeenCalledWith(CTX, {
      name: "Plan verde (copia)", kind: "PLAN", origin: "DESIGN_COPY", sourceDesignId: "d1", content: blankPlanDesign(),
    });
  });
});

describe("archivar, restaurar, predeterminado", () => {
  it("archive returns wasDefault and revalidates", async () => {
    mocks.archiveDocumentDesign.mockResolvedValue({ wasDefault: true });
    expect(await actions.archiveDocumentDesignAction("d1")).toEqual({ ok: true, wasDefault: true });
    expect(mocks.archiveDocumentDesign).toHaveBeenCalledWith(CTX, "d1");
    expect(mocks.revalidate).toHaveBeenCalledWith("/plantillas/disenos");
  });

  it("restore and setDefault pass ctx", async () => {
    expect(await actions.restoreDocumentDesignAction("d1")).toEqual({ ok: true });
    expect(await actions.setDefaultDocumentDesignAction("d1")).toEqual({ ok: true });
    expect(mocks.restoreDocumentDesign).toHaveBeenCalledWith(CTX, "d1");
    expect(mocks.setDefaultDocumentDesign).toHaveBeenCalledWith(CTX, "d1");
  });
});

describe("vista previa sin pacientes", () => {
  it("classic renders the sample plan with the tenant branding, without reading plans or patients", async () => {
    const res = await actions.previewDocumentDesignAction({ system: "classic" });
    expect(res).toEqual({ ok: true, pdfBase64: Buffer.from("%PDF-1.4 fake").toString("base64") });
    expect(mocks.loadDesignBranding).toHaveBeenCalledWith(CTX);
    const [design, input, branding] = mocks.renderDesignedPlanPdf.mock.calls[0]!;
    expect(design).toEqual(NUMA_PLAN_DESIGN);
    expect(input).toMatchObject({ ...SAMPLE_PLAN_INPUT, issuedAt: expect.any(Date) });
    expect(input.patientName).toBe("Paciente de ejemplo");
    expect(branding).toEqual({ branding: true });
    expect(mocks.runPdfRender).toHaveBeenCalledTimes(1);
    expect(mocks.getPlan).not.toHaveBeenCalled();
    expect(mocks.patientAccess).not.toHaveBeenCalled();
  });

  const TEMPLATE = {
    title: "Menú vegetariano",
    notes: null,
    sections: [{ id: "s1", title: "Agua", body: "2 litros" }],
    meals: [{ id: "m1", name: "Desayuno", mode: "EVERY_DAY", isOptions: false, items: [{ id: "i1", foodId: null, food: null, customLabel: "Té", quantityGrams: null, notes: null, weekday: null }] }],
  };

  it("with a menu of the tenant → that menu, still with the sample patient", async () => {
    mocks.getTemplate.mockResolvedValue(TEMPLATE);
    expect(await actions.previewDocumentDesignAction({ content: blankPlanDesign(), menuId: "menu-1" })).toMatchObject({ ok: true });
    expect(mocks.getTemplate).toHaveBeenCalledWith("menu-1", "tenant-a");
    const input = mocks.renderDesignedPlanPdf.mock.calls[0]![1];
    expect(input).toMatchObject({ planTitle: "Menú vegetariano", patientName: "Paciente de ejemplo", sections: [{ title: "Agua", body: "2 litros" }] });
    expect(input.meals[0].items[0].customLabel).toBe("Té");
    expect(mocks.patientAccess).not.toHaveBeenCalled();
    const loaded = await actions.loadDesignMenuAction("menu-1");
    expect(loaded).toMatchObject({ ok: true, input: { planTitle: "Menú vegetariano" } });
  });

  it("a menu that does not exist or is of another tenant → not_found without rendering", async () => {
    mocks.getTemplate.mockResolvedValue(null);
    expect(await actions.previewDocumentDesignAction({ content: blankPlanDesign(), menuId: "ajeno" })).toMatchObject({ ok: false, code: "not_found" });
    expect(await actions.loadDesignMenuAction("ajeno")).toMatchObject({ ok: false, code: "not_found" });
    expect(mocks.renderDesignedPlanPdf).not.toHaveBeenCalled();
  });

  it("an image of another tenant (missing in the render map) → invalid without rendering", async () => {
    mocks.getDocumentAssetsForRender.mockResolvedValue(new Map());
    expect(await actions.previewDocumentDesignAction({ content: withImage() })).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.invalidContent });
    expect(mocks.getDocumentAssetsForRender).toHaveBeenCalledWith(CTX, [ASSET]);
    expect(mocks.renderDesignedPlanPdf).not.toHaveBeenCalled();
  });

  it("invalid content → invalid without rendering", async () => {
    expect(await actions.previewDocumentDesignAction({ content: { foo: 1 } })).toMatchObject({ ok: false, code: "invalid" });
    expect(mocks.renderDesignedPlanPdf).not.toHaveBeenCalled();
  });

  it("busy queue → renderBusy", async () => {
    mocks.runPdfRender.mockRejectedValue(new PdfRenderBusyError());
    expect(await actions.previewDocumentDesignAction({ system: "classic" })).toEqual({ ok: false, code: "busy", error: DESIGN_TEXT.renderBusy });
  });
});

describe("imágenes", () => {
  const big = () => {
    const b = new Uint8Array(2 * 1024 * 1024 + 1);
    b.set(png(10, 10));
    return b;
  };

  it.each([
    ["SVG", new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), "x.svg", "image/svg+xml"],
    ["PDF renamed to .png", new TextEncoder().encode("%PDF-1.7\n1 0 obj"), "x.png", "image/png"],
    ["2 MB + 1", big(), "x.png", "image/png"],
    ["empty", new Uint8Array(0), "x.png", "image/png"],
  ] as const)("%s → imageInvalid without saving", async (_n, bytes, name, type) => {
    expect(await actions.uploadDocumentAssetAction(form(bytes, name, type))).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.imageInvalid });
    expect(mocks.normalizeDesignImage).not.toHaveBeenCalled();
    expect(mocks.createDocumentAsset).not.toHaveBeenCalled();
  });

  it("no file → imageInvalid", async () => {
    expect(await actions.uploadDocumentAssetAction(new FormData())).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.imageInvalid });
  });

  it("sharp cannot read it → imageInvalid without saving", async () => {
    mocks.normalizeDesignImage.mockRejectedValue(new InvalidDesignImageError());
    expect(await actions.uploadDocumentAssetAction(form(png(10, 10)))).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.imageInvalid });
    expect(mocks.createDocumentAsset).not.toHaveBeenCalled();
  });

  it("valid PNG is normalized and saved with the session context", async () => {
    const normalized = { data: Buffer.from("normalized"), mimeType: "image/png", width: 10, height: 10 };
    mocks.normalizeDesignImage.mockResolvedValue(normalized);
    mocks.createDocumentAsset.mockResolvedValue({ id: ASSET, width: 10, height: 10, reused: false });
    expect(await actions.uploadDocumentAssetAction(form(png(10, 10)))).toEqual({ ok: true, asset: { id: ASSET, width: 10, height: 10 } });
    expect(mocks.normalizeDesignImage).toHaveBeenCalledWith(expect.any(Buffer), "image/png");
    expect(mocks.createDocumentAsset).toHaveBeenCalledWith(CTX, normalized);
  });

  it("quota → assetQuota", async () => {
    mocks.normalizeDesignImage.mockResolvedValue({ data: Buffer.from("n"), mimeType: "image/png", width: 10, height: 10 });
    mocks.createDocumentAsset.mockRejectedValue(derr("asset_quota"));
    expect(await actions.uploadDocumentAssetAction(form(png(10, 10)))).toEqual({ ok: false, code: "limit", error: DESIGN_TEXT.assetQuota });
  });

  it("delete in use → assetInUse", async () => {
    mocks.deleteDocumentAsset.mockRejectedValue(derr("asset_in_use"));
    expect(await actions.deleteDocumentAssetAction("a1")).toEqual({ ok: false, code: "invalid", error: DESIGN_TEXT.assetInUse });
    expect(mocks.deleteDocumentAsset).toHaveBeenCalledWith(CTX, "a1");
  });
});

describe("receta para el lienzo", () => {
  const recipe = {
    id: "r1", name: "Rollos de acelga", status: "PUBLISHED", type: null, portionHousehold: "2 rollos", yieldPortions: 4, perPortion: { kcal: 200 }, macrosIncomplete: false,
    photo: { id: "f1", credit: "Ana" }, sourceName: "Nutriarte", preparation: "Lavar.", tips: null, ingredients: [{ name: "Acelga", household: "3 hojas", grams: 90, noQuantity: false }],
  };
  const image = { data: Buffer.from("jpg"), mimeType: "image/jpeg", width: 1200, height: 900 };
  beforeEach(() => {
    mocks.getRecipePreview.mockResolvedValue(recipe);
    mocks.getPhotoBytes.mockResolvedValue({ data: Buffer.from("webp"), mimeType: "image/webp" });
    mocks.recipePhotoToDesignImage.mockResolvedValue(image);
    mocks.createDocumentAsset.mockResolvedValue({ id: ASSET, width: 1200, height: 900, reused: false });
  });

  it("trae los textos y copia la foto, todo del consultorio de la sesión", async () => {
    expect(await actions.loadDesignRecipeAction("r1")).toEqual({
      ok: true,
      recipe: {
        name: recipe.name, yieldPortions: 4, portionHousehold: "2 rollos", ingredients: recipe.ingredients, preparation: "Lavar.", tips: null, sourceName: "Nutriarte", photoCredit: "Ana",
        photo: { id: ASSET, width: 1200, height: 900 }, photoLeftOut: null,
      },
    });
    expect(mocks.getRecipePreview).toHaveBeenCalledWith("r1", "tenant-a");
    expect(mocks.getPhotoBytes).toHaveBeenCalledWith("tenant-a", "f1", "full");
    expect(mocks.createDocumentAsset).toHaveBeenCalledWith(CTX, image);
  });

  it.each([["inexistente o ajena", null], ["archivada", { ...recipe, status: "ARCHIVED" }]])("%s → not_found y no copia nada", async (_n, found) => {
    mocks.getRecipePreview.mockResolvedValue(found);
    expect(await actions.loadDesignRecipeAction("r1")).toMatchObject({ ok: false, code: "not_found" });
    expect(mocks.createDocumentAsset).not.toHaveBeenCalled();
  });

  it("sin foto no toca las imágenes", async () => {
    mocks.getRecipePreview.mockResolvedValue({ ...recipe, photo: null });
    expect(await actions.loadDesignRecipeAction("r1")).toMatchObject({ ok: true, recipe: { photo: null, photoLeftOut: null, photoCredit: null } });
    expect(mocks.createDocumentAsset).not.toHaveBeenCalled();
  });

  it("con el cupo de imágenes lleno, o una foto que no se puede leer, viene igual y lo dice", async () => {
    mocks.createDocumentAsset.mockRejectedValue(derr("asset_quota"));
    expect(await actions.loadDesignRecipeAction("r1")).toMatchObject({ ok: true, recipe: { name: recipe.name, photo: null, photoLeftOut: "quota" } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.recipePhotoToDesignImage.mockRejectedValue(new InvalidDesignImageError());
    expect(await actions.loadDesignRecipeAction("r1")).toMatchObject({ ok: true, recipe: { photo: null, photoLeftOut: "error" } });
    log.mockRestore();
  });
});

describe("lienzo libre", () => {
  const free = (assetId?: string): FreeDesign => {
    const d = blankFreeDesign();
    if (assetId) d.pages[0]!.elements.push({ id: "foto-de-prueba", type: "image", assetId, x: 0, y: 0, w: 100, h: 100, rotation: 0, opacity: 1, radius: 0, flip: false });
    return d;
  };

  it("se guarda como lienzo libre", async () => {
    mocks.saveDocumentDesign.mockResolvedValue({ status: "ok", revision: 2 });
    await actions.saveDocumentDesignAction({ id: "d1", expectedRevision: 1, name: "Ficha", content: free() });
    expect(mocks.saveDocumentDesign).toHaveBeenCalledWith(CTX, expect.objectContaining({ content: free() }));
  });

  it("la vista previa usa su propio render, con las imágenes del consultorio", async () => {
    const assets = new Map([[ASSET, {}]]);
    mocks.getDocumentAssetsForRender.mockResolvedValue(assets);
    mocks.runPdfRender.mockImplementation((fn: () => unknown) => fn());
    mocks.renderFreeDesignPdf.mockResolvedValue(Buffer.from("%PDF"));
    const res = await actions.previewDocumentDesignAction({ content: free(ASSET) });
    expect(res.ok).toBe(true);
    expect(mocks.renderFreeDesignPdf).toHaveBeenCalledWith(free(ASSET), expect.any(String), assets);
    expect(mocks.renderDesignedPlanPdf).not.toHaveBeenCalled();
  });

  it("una imagen de otro consultorio no se imprime", async () => {
    mocks.getDocumentAssetsForRender.mockResolvedValue(new Map());
    const res = await actions.previewDocumentDesignAction({ content: free(ASSET) });
    expect(res).toMatchObject({ ok: false, code: "invalid" });
    expect(mocks.renderFreeDesignPdf).not.toHaveBeenCalled();
  });
});
