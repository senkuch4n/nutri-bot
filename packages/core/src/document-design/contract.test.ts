import { describe, expect, it } from "vitest";
import { blankPlanDesign } from "./catalog";
import { CLASSIC_PLAN_DESIGN } from "./classic";
import { NUMA_PLAN_DESIGN } from "./numa";
import { DOCUMENT_DESIGN_LIMITS, MEALS_LAYOUTS } from "./contract";
import { parseDocumentDesign, parseDocumentDesignForSave } from "./migrate";
import { designWithEveryBlock } from "./test-fixtures.test-data";

const clone = <T>(v: T): T => structuredClone(v);
type Doc = ReturnType<typeof designWithEveryBlock>;
function mutate(fn: (d: Record<string, any>) => void): unknown {
  const d = clone(designWithEveryBlock()) as unknown as Record<string, any>;
  fn(d);
  return d;
}
const reasonOf = (raw: unknown) => {
  const r = parseDocumentDesign(raw);
  return r.ok ? "ok" : r.reason;
};

describe("contrato v1: documentos válidos", () => {
  it("el de Numa, Clásico, en blanco y uno con cada tipo de bloque parsean", () => {
    for (const doc of [NUMA_PLAN_DESIGN, CLASSIC_PLAN_DESIGN, blankPlanDesign(), designWithEveryBlock()]) {
      const r = parseDocumentDesign(clone(doc));
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.content).toEqual(doc);
        expect(r.migratedFrom).toBeNull();
      }
    }
  });

  it("un texto con una dirección es texto plano válido", () => {
    const raw = mutate((d) => {
      d.body.blocks[7].text = "Seguime en instagram.com/x\nGracias";
    });
    expect(reasonOf(raw)).toBe("ok");
  });

  it("recorta labels y títulos", () => {
    const raw = mutate((d) => {
      d.body.blocks[1].label = "  Paciente:  ";
    });
    const r = parseDocumentDesign(raw);
    expect(r.ok && (r.content.body.blocks[1] as { label: string }).label).toBe("Paciente:");
  });
});

describe("contrato v1: documentos inválidos", () => {
  const cases: [string, (d: Record<string, any>) => void, string][] = [
    ["tipo de bloque desconocido", (d) => d.body.blocks.push({ id: "unknown-1", type: "video" }), "invalid"],
    ["prop onClick", (d) => (d.body.blocks[0].onClick = "alert(1)"), "invalid"],
    ["prop src", (d) => (d.body.blocks[12].src = "https://evil.test/x.png"), "invalid"],
    ["prop tenantId en la raíz", (d) => (d.tenantId = "tenant-b"), "invalid"],
    ["assetId URL", (d) => (d.body.blocks[12].assetId = "https://evil.test/x.png"), "invalid"],
    ["hex inválido", (d) => (d.body.blocks[7].color = "#12345"), "invalid"],
    ["acento del tema inválido", (d) => (d.theme.accent = "red"), "invalid"],
    ["ids repetidos", (d) => (d.body.blocks[1].id = d.body.blocks[0].id), "invalid"],
    ["id repetido entre zonas", (d) => (d.footer.blocks[0].id = d.header.blocks[0].id), "invalid"],
    ["id corto", (d) => (d.body.blocks[0].id = "abc"), "invalid"],
    ["footerText en el cuerpo", (d) => d.body.blocks.push({ id: "ftr-in-body", type: "footerText", sizePt: 8, color: "muted", align: "left" }), "invalid"],
    ["meals en la cabecera", (d) => (d.header.blocks[2] = { ...d.body.blocks[3], id: "meals-in-hdr" }), "invalid"],
    ["4 bloques en la cabecera", (d) => d.header.blocks.push({ id: "hdr-logo-4", type: "logo", heightPt: 40, align: "left" }), "invalid"],
    ["61 bloques en el cuerpo", (d) => {
      d.body.blocks = Array.from({ length: 61 }, (_, i) => ({ id: `spacer-${String(i).padStart(3, "0")}`, type: "spacer", heightPt: 8 }));
    }, "invalid"],
    ["caracteres de control", (d) => (d.body.blocks[7].text = "hola\u0007"), "invalid"],
    ["número fuera de rango", (d) => (d.body.blocks[0].sizePt = 99), "invalid"],
    ["número no finito", (d) => (d.body.blocks[9].heightPt = Number.POSITIVE_INFINITY), "invalid"],
    ["widthPct no entero", (d) => (d.body.blocks[12].widthPct = 33.5), "invalid"],
    ["margen no entero", (d) => (d.page.marginsPt.top = 20.5), "invalid"],
    ["texto vacío", (d) => (d.body.blocks[7].text = ""), "invalid"],
    ["schemaVersion 2", (d) => (d.schemaVersion = 2), "unsupported_version"],
    ["schemaVersion 0", (d) => (d.schemaVersion = 0), "unsupported_version"],
    ["schemaVersion no entero", (d) => (d.schemaVersion = 1.5), "unsupported_version"],
  ];
  it.each(cases)("%s", (_name, fn, reason) => {
    expect(reasonOf(mutate(fn))).toBe(reason);
  });

  it("JSON de más de 128 KB → too_large", () => {
    const raw = mutate((d) => {
      d.body.blocks = Array.from({ length: 60 }, (_, i) => ({
        id: `text-blk-${String(i).padStart(3, "0")}`, type: "text", text: "ñ".repeat(1200), sizePt: 10, weight: "regular",
        color: "text", align: "left", background: null, borderWidthPt: 0, borderColor: "accent", paddingPt: 0, marginTopPt: 0,
      }));
    });
    expect(new TextEncoder().encode(JSON.stringify(raw)).length).toBeGreaterThan(DOCUMENT_DESIGN_LIMITS.maxContentBytes);
    expect(reasonOf(raw)).toBe("too_large");
  });

  it("no objeto → invalid; issueCount > 0", () => {
    for (const raw of [null, "x", 3, [], undefined]) {
      const r = parseDocumentDesign(raw);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.issueCount).toBeGreaterThan(0);
    }
  });

  it("parseDocumentDesignForSave exige la versión vigente", () => {
    expect(parseDocumentDesignForSave(clone(CLASSIC_PLAN_DESIGN)).ok).toBe(true);
    const r = parseDocumentDesignForSave({ ...clone(CLASSIC_PLAN_DESIGN), schemaVersion: 0 });
    expect(r.ok ? "ok" : r.reason).toBe("unsupported_version");
  });

  it("comidas: un diseño anterior (sin layout) sigue igual; los layouts nuevos valen y uno desconocido no", () => {
    const withLayout = (layout?: unknown) =>
      mutate((d) => {
        const meals = d.body.blocks.find((b: { type: string }) => b.type === "meals");
        if (layout === undefined) delete meals.layout;
        else meals.layout = layout;
      });
    const old = withLayout();
    const parsed = parseDocumentDesign(old);
    expect(parsed.ok && parsed.content).toEqual(old);
    for (const layout of MEALS_LAYOUTS) expect(parseDocumentDesign(withLayout(layout)).ok).toBe(true);
    expect(reasonOf(withLayout("grid"))).toBe("invalid");
  });

  it("los diseños en código están congelados", () => {
    expect(Object.isFrozen(CLASSIC_PLAN_DESIGN)).toBe(true);
    expect(Object.isFrozen(NUMA_PLAN_DESIGN.body.blocks[0])).toBe(true);
    expect(Object.isFrozen(CLASSIC_PLAN_DESIGN.body.blocks[0])).toBe(true);
    expect(() => {
      (CLASSIC_PLAN_DESIGN.body.blocks as unknown as unknown[]).push({});
    }).toThrow();
  });

  it("el tipo Doc es el contrato", () => {
    const d: Doc = designWithEveryBlock();
    expect(d.kind).toBe("PLAN");
  });
});
