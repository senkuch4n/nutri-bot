import { describe, expect, it } from "vitest";
import { z } from "zod";
import { CLASSIC_PLAN_DESIGN } from "./classic";
import { documentDesignV1Schema } from "./contract";
import { migrateDocumentDesign, validateDesignName, type DesignMigrationStep } from "./migrate";

// "El sistema ya usa v2": v2 renombra theme.baseSizePt → theme.bodySizePt.
const v2Schema = z
  .object({
    schemaVersion: z.literal(2),
    theme: z.object({ bodySizePt: z.number() }).passthrough(),
    body: z.object({ blocks: z.array(z.object({ id: z.string(), type: z.string() }).passthrough()) }),
  })
  .passthrough();
const step: DesignMigrationStep = (doc) => {
  const theme = { ...(doc.theme as Record<string, unknown>) };
  theme.bodySizePt = theme.baseSizePt;
  delete theme.baseSizePt;
  return { ...doc, schemaVersion: 2, theme };
};

describe("migrateDocumentDesign", () => {
  it("un doc v1 se abre migrado a v2 con los mismos bloques", () => {
    const raw = structuredClone(CLASSIC_PLAN_DESIGN);
    const r = migrateDocumentDesign(raw, { current: 2, steps: { 1: step }, schemas: { 1: documentDesignV1Schema, 2: v2Schema } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(1);
    const content = r.content as unknown as { schemaVersion: number; theme: Record<string, unknown>; body: { blocks: unknown[] } };
    expect(content.schemaVersion).toBe(2);
    expect(content.theme.bodySizePt).toBe(10);
    expect(content.theme.baseSizePt).toBeUndefined();
    expect(content.body.blocks).toEqual(CLASSIC_PLAN_DESIGN.body.blocks);
    // No muta la entrada.
    expect(raw.theme.baseSizePt).toBe(10);
  });

  it("falta el paso → unsupported_version", () => {
    const r = migrateDocumentDesign(structuredClone(CLASSIC_PLAN_DESIGN), { current: 2, steps: {}, schemas: { 2: v2Schema } });
    expect(r).toEqual({ ok: false, reason: "unsupported_version", issueCount: 1 });
  });

  it("un paso que tira → invalid", () => {
    const r = migrateDocumentDesign(structuredClone(CLASSIC_PLAN_DESIGN), {
      current: 2,
      steps: { 1: () => { throw new Error("x"); } },
      schemas: { 2: v2Schema },
    });
    expect(r.ok ? "ok" : r.reason).toBe("invalid");
  });
});

describe("validateDesignName", () => {
  it("acepta 1..80 y recorta", () => {
    expect(validateDesignName("  Plan verde ")).toEqual({ ok: true, name: "Plan verde" });
    expect(validateDesignName("x".repeat(80))).toEqual({ ok: true, name: "x".repeat(80) });
  });
  it.each(["", "   ", "x".repeat(81), 3, null, "a\nb", "a\u0000b"])("rechaza %j con el texto de la HU", (raw) => {
    expect(validateDesignName(raw)).toEqual({ ok: false, error: "El nombre tiene que tener entre 1 y 80 caracteres." });
  });
});
