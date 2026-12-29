import { describe, expect, it } from "vitest";
import { DESIGN_BLOCK_CATALOG, blankPlanDesign, canPlaceBlock, createBlock } from "./catalog";
import { bodyBlockSchema, zoneBlockSchema, type DesignBlockType } from "./contract";
import { parseDocumentDesign } from "./migrate";

const ALL_TYPES: DesignBlockType[] = [
  "logo", "professional", "footerText", "pageNumber", "text", "planTitle", "planHeading", "patientData", "patientName", "issueDate", "meals",
  "planSections", "planNotes", "signature", "image", "divider", "spacer",
];

describe("catálogo de bloques", () => {
  it("tiene una entrada por tipo, con los labels de la SDD", () => {
    expect(DESIGN_BLOCK_CATALOG.map((e) => e.type).sort()).toEqual([...ALL_TYPES].sort());
    const label = (t: DesignBlockType) => DESIGN_BLOCK_CATALOG.find((e) => e.type === t)?.label;
    expect(label("professional")).toBe("Datos de la profesional");
    expect(label("patientName")).toBe("Datos de la paciente");
    expect(label("meals")).toBe("Comidas del plan");
    expect(label("planSections")).toBe("Textos del plan");
  });

  it("canPlaceBlock: cabecera/pie solo logo, profesional, texto del pie, número y texto; cuerpo todo salvo pie y número", () => {
    const zoneOk = ["logo", "professional", "footerText", "pageNumber", "text"];
    for (const t of ALL_TYPES) {
      expect(canPlaceBlock(t, "header")).toBe(zoneOk.includes(t));
      expect(canPlaceBlock(t, "footer")).toBe(zoneOk.includes(t));
      expect(canPlaceBlock(t, "body")).toBe(t !== "footerText" && t !== "pageNumber");
    }
  });

  it("createBlock de cada tipo parsea en las zonas donde se puede poner", () => {
    for (const t of ALL_TYPES) {
      const b = createBlock(t, `blk-${t}-01`, { assetId: "ckasset0000000000000000a" });
      expect(b.type).toBe(t);
      if (canPlaceBlock(t, "body")) expect(bodyBlockSchema.safeParse(b).success).toBe(true);
      if (canPlaceBlock(t, "header")) expect(zoneBlockSchema.safeParse(b).success).toBe(true);
    }
  });

  it("image sin assetId tira", () => {
    expect(() => createBlock("image", "blk-image-01")).toThrow("document_design:image_needs_asset");
  });

  it("blankPlanDesign: A4 vertical, sin bloques, y parsea", () => {
    const d = blankPlanDesign();
    expect(d.page).toMatchObject({ size: "A4", orientation: "portrait" });
    expect(d.header.blocks).toEqual([]);
    expect(d.body.blocks).toEqual([]);
    expect(d.footer.blocks).toEqual([]);
    expect(parseDocumentDesign(d).ok).toBe(true);
    expect(blankPlanDesign()).not.toBe(d);
  });
});
