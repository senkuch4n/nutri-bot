// HU-032a (SDD 13.3): probe de dos consultorios para los diseños de PDF. Correr solo vía
// test-document-designs-per-tenant.sh, contra su Postgres descartable (nunca la base de desarrollo).
import assert from "node:assert/strict";
import { after, describe, test } from "node:test";
import sharp from "sharp";
import { CLASSIC_PLAN_DESIGN, blankPlanDesign, type DocumentDesignV1 } from "@nutri-bot/core/document-design";
import { prisma } from "../index";
import {
  DocumentDesignError,
  archiveDocumentDesign,
  createDocumentAsset,
  createDocumentDesign,
  deleteDocumentAsset,
  duplicateDocumentDesign,
  getDocumentAssetBytes,
  getDocumentDesign,
  renameDocumentDesign,
  saveDocumentDesign,
  setDefaultDocumentDesign,
} from "../domain/documentDesigns";
import { savePlanPdf } from "../domain/nutritionPlans";
import { normalizeDesignImage } from "../media/design-image";

if (process.env.DESIGN_TENANTS_DISPOSABLE !== "1" ||
    !/^postgresql:\/\/postgres:[a-f0-9]{36}@127\.0\.0\.1:\d+\/dd_tenants$/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Run test-document-designs-per-tenant.sh for disposable PostgreSQL.");
}

after(() => prisma.$disconnect());

const A = { tenantId: "dd-a", userId: "dd-user-a" };
const B = { tenantId: "dd-b", userId: "dd-user-b" };

async function png(seed: number) {
  const raw = await sharp({ create: { width: 8 + seed, height: 8, channels: 3, background: { r: seed % 256, g: 80, b: 120 } } })
    .png()
    .toBuffer();
  return normalizeDesignImage(raw, "image/png");
}

function withImage(assetId: string): DocumentDesignV1 {
  const d = structuredClone(CLASSIC_PLAN_DESIGN) as DocumentDesignV1;
  d.body.blocks.push({ id: "probe-image1", type: "image", assetId, widthPct: 40, align: "center", marginTopPt: 0 });
  return d;
}

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "ok";
  } catch (err) {
    return err instanceof DocumentDesignError ? err.code : "other";
  }
}

async function rejectsSql(sql: string, pattern: RegExp) {
  await assert.rejects(prisma.$executeRawUnsafe(sql), (err: unknown) => pattern.test(String((err as Error).message)));
}

const fingerprint = (id: string) =>
  prisma.documentDesign.findUniqueOrThrow({ where: { id }, select: { updatedAt: true, revision: true, name: true, status: true, isDefault: true, content: true } });

let designA = "";
let assetA = "";

describe("HU-032a: diseños por consultorio", () => {
  test("1. B no ve ni modifica el diseño ni la imagen de A", async () => {
    const img = await png(1);
    assetA = (await createDocumentAsset(A, img)).id;
    designA = (await createDocumentDesign(A, { name: "Plan verde", kind: "PLAN", origin: "SYSTEM_COPY", content: withImage(assetA) })).id;
    const before = await fingerprint(designA);

    assert.equal(await getDocumentDesign(B, designA), null);
    assert.equal(await getDocumentAssetBytes(B, assetA), null);
    assert.equal(await code(duplicateDocumentDesign(B, designA)), "not_found");
    assert.equal(await code(saveDocumentDesign(B, { id: designA, expectedRevision: 1, name: "X", content: blankPlanDesign() })), "not_found");
    assert.equal(await code(renameDocumentDesign(B, { id: designA, name: "X" })), "not_found");
    assert.equal(await code(archiveDocumentDesign(B, designA)), "not_found");
    assert.equal(await code(setDefaultDocumentDesign(B, designA)), "not_found");
    assert.equal(await code(deleteDocumentAsset(B, assetA)), "not_found");
    assert.deepEqual(await fingerprint(designA), before);

    // Round-trip del JSON (guardar y reabrir).
    const reopened = await getDocumentDesign(A, designA);
    assert.deepEqual(reopened?.content, withImage(assetA));
    const bytes = await getDocumentAssetBytes(A, assetA);
    assert.ok(bytes && bytes.data.equals(img.data));
  });

  test("2. B no puede usar la imagen de A (dominio y FK compuesta)", async () => {
    const counts = async () => [
      await prisma.documentDesign.count({ where: { tenantId: B.tenantId } }),
      await prisma.documentDesignAsset.count({ where: { tenantId: B.tenantId } }),
    ];
    const before = await counts();
    assert.equal(await code(createDocumentDesign(B, { name: "Robo", kind: "PLAN", origin: "BLANK", content: withImage(assetA) })), "invalid");
    assert.deepEqual(await counts(), before);

    const designB = (await createDocumentDesign(B, { name: "Propio", kind: "PLAN", origin: "BLANK", content: blankPlanDesign() })).id;
    assert.equal(await code(saveDocumentDesign(B, { id: designB, expectedRevision: 1, name: "Propio", content: withImage(assetA) })), "invalid");
    await rejectsSql(
      `INSERT INTO "DocumentDesignAsset" ("designId", "assetId", "tenantId") VALUES ('${designB}', '${assetA}', 'dd-b')`,
      /foreign key|23503|DocumentDesignAsset_assetId_tenantId_fkey/i,
    );
    await rejectsSql(
      `INSERT INTO "DocumentDesignAsset" ("designId", "assetId", "tenantId") VALUES ('${designB}', '${assetA}', 'dd-a')`,
      /foreign key|23503|DocumentDesignAsset_designId_tenantId_fkey/i,
    );
  });

  test("3. el plan de A no puede guardar un PDF con un diseño de B; el PDF de A queda intacto", async () => {
    const designB = (await createDocumentDesign(B, { name: "De B", kind: "PLAN", origin: "BLANK", content: blankPlanDesign() })).id;
    const before = await prisma.nutritionPlan.findUniqueOrThrow({ where: { id: "dd-a-plan" }, select: { pdfData: true, pdfFileName: true, pdfDesignId: true } });
    await assert.rejects(savePlanPdf(A, "dd-a-plan", { data: Buffer.from("%PDF-nuevo"), fileName: "x.pdf", design: { id: designB, revision: 1 } }));
    const after = await prisma.nutritionPlan.findUniqueOrThrow({ where: { id: "dd-a-plan" }, select: { pdfData: true, pdfFileName: true, pdfDesignId: true } });
    assert.deepEqual(after, before);

    await savePlanPdf(A, "dd-a-plan", { data: Buffer.from("%PDF-ok"), fileName: "ok.pdf", design: { id: designA, revision: 1 } });
    const ok = await prisma.nutritionPlan.findUniqueOrThrow({ where: { id: "dd-a-plan" }, select: { pdfDesignId: true, pdfDesignRevision: true } });
    assert.deepEqual(ok, { pdfDesignId: designA, pdfDesignRevision: 1 });
    // El diseño en uso por un plan no se puede borrar (Restrict).
    await rejectsSql(`DELETE FROM "DocumentDesign" WHERE id = '${designA}'`, /foreign key|23503/i);
    // CHECK: id sin revisión.
    await rejectsSql(`UPDATE "NutritionPlan" SET "pdfDesignRevision" = NULL WHERE id = 'dd-a-plan'`, /NutritionPlan_pdf_design_check/);
  });

  test("4. un solo predeterminado por consultorio; archivado ⇒ no predeterminado", async () => {
    const second = (await createDocumentDesign(A, { name: "Segundo", kind: "PLAN", origin: "BLANK", content: blankPlanDesign() })).id;
    await setDefaultDocumentDesign(A, designA);
    await setDefaultDocumentDesign(A, second);
    const defaults = await prisma.documentDesign.findMany({ where: { tenantId: A.tenantId, isDefault: true }, select: { id: true } });
    assert.deepEqual(defaults, [{ id: second }]);
    await rejectsSql(`UPDATE "DocumentDesign" SET "isDefault" = true WHERE id = '${designA}'`, /23505|\("tenantId", kind\)=\(dd-a, PLAN\) already exists/);
    await rejectsSql(
      `UPDATE "DocumentDesign" SET status = 'ARCHIVED', "archivedAt" = now() WHERE id = '${second}'`,
      /DocumentDesign_archived_not_default_check/,
    );
    await rejectsSql(`UPDATE "DocumentDesign" SET name = ' con espacios ' WHERE id = '${second}'`, /DocumentDesign_name_check/);
    const { wasDefault } = await archiveDocumentDesign(A, second);
    assert.equal(wasDefault, true);
    await prisma.documentDesign.findUniqueOrThrow({ where: { id: second } }).then((d) => {
      assert.equal(d.isDefault, false);
      assert.equal(d.status, "ARCHIVED");
    });
  });

  test("5. conflicto: dos guardados con la misma revisión → el segundo 'conflict'", async () => {
    const id = (await createDocumentDesign(A, { name: "Conflicto", kind: "PLAN", origin: "BLANK", content: blankPlanDesign() })).id;
    const first = blankPlanDesign();
    first.body.blocks.push({ id: "spacer-first", type: "spacer", heightPt: 10 });
    const second = blankPlanDesign();
    second.body.blocks.push({ id: "spacer-other", type: "spacer", heightPt: 99 });
    assert.deepEqual(await saveDocumentDesign(A, { id, expectedRevision: 1, name: "Conflicto", content: first }), { revision: 2 });
    assert.equal(await code(saveDocumentDesign(A, { id, expectedRevision: 1, name: "Conflicto", content: second })), "conflict");
    const stored = await getDocumentDesign(A, id);
    assert.deepEqual(stored?.content, first);
    assert.equal(stored?.revision, 2);
  });

  test("6. cuota de 30 imágenes y reuso de la misma imagen", async () => {
    const first = await png(100);
    const a = await createDocumentAsset(B, first);
    const again = await createDocumentAsset(B, first);
    assert.equal(again.id, a.id);
    assert.equal(again.reused, true);
    for (let i = 1; i < 30; i++) await createDocumentAsset(B, await png(100 + i));
    assert.equal(await prisma.documentAsset.count({ where: { tenantId: B.tenantId } }), 30);
    assert.equal(await code(createDocumentAsset(B, await png(200))), "asset_quota");
    assert.equal(await prisma.documentAsset.count({ where: { tenantId: B.tenantId } }), 30);
  });

  test("7. borrar una imagen en uso → asset_in_use; sin uso se borra", async () => {
    assert.equal(await code(deleteDocumentAsset(A, assetA)), "asset_in_use");
    const free = await createDocumentAsset(A, await png(7));
    await deleteDocumentAsset(A, free.id);
    assert.equal(await getDocumentAssetBytes(A, free.id), null);
  });
});
