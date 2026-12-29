import { describe, expect, it } from "vitest";
import { blankPlanDesign, collectContentAssetIds, isFreeDesign, parseDesignContent, parseDesignContentForSave, parseDocumentDesign } from "../index";
import { FREE_LIMITS, blankFreeDesign, blankFreePage, type FreeDesign, type FreeText } from "./contract";
import { cleanFreeText, freeMarkers, layoutFreeText } from "./text-layout";

const A = "ckasset0000000000000000a";
const B = "ckasset0000000000000000b";
const box = (id: string) => ({ id, x: 0, y: 0, w: 100, h: 50, rotation: 0, opacity: 1 });
const image = (id: string, assetId: string) => ({ ...box(id), type: "image" as const, assetId, radius: 0, flip: false });

function design(over: (d: FreeDesign) => void = () => {}): FreeDesign {
  const d = blankFreeDesign();
  over(d);
  return d;
}

describe("contenido de un diseño", () => {
  it("lee los dos tipos y los distingue", () => {
    const free = parseDesignContent(design());
    const plan = parseDesignContent(blankPlanDesign());
    expect(free.ok && isFreeDesign(free.content)).toBe(true);
    expect(plan.ok && isFreeDesign(plan.content)).toBe(false);
  });

  it("un lienzo libre nunca sirve para imprimir un plan", () => {
    expect(parseDocumentDesign(design()).ok).toBe(false);
  });

  it("no guarda ids repetidos, campos de más ni medidas fuera de rango", () => {
    const bad = [
      design((d) => d.pages.push(blankFreePage(d.pages[0]!.id))),
      design((d) => d.pages[0]!.elements.push({ ...image("imagen-uno", A), extra: 1 } as never)),
      design((d) => d.pages[0]!.elements.push({ ...image("imagen-uno", A), w: FREE_LIMITS.maxSize + 1 })),
      design((d) => (d.pages = [])),
    ];
    expect(parseDesignContentForSave(design((d) => d.pages[0]!.elements.push(image("imagen-uno", A)))).ok).toBe(true);
    for (const d of bad) expect(parseDesignContentForSave(d).ok).toBe(false);
  });

  it("junta las imágenes de todas las hojas, también las de fondo, sin repetir", () => {
    const d = design((x) => {
      x.pages[0]!.elements.push(image("imagen-uno", A), image("imagen-dos", A));
      x.pages.push({ ...blankFreePage("pagina-2"), background: { color: "#FFFFFF", texture: "none", assetId: B } });
    });
    expect(collectContentAssetIds(d)).toEqual([A, B]);
  });
});

describe("renglones", () => {
  // Cada letra mide 10.
  const measure = (s: string) => s.length * 10;
  const el = (over: Partial<FreeText>) => ({ text: "", size: 10, list: "none" as const, align: "left" as const, w: 100, ...over });
  const texts = (over: Partial<FreeText>) => layoutFreeText(el(over), measure).map((l) => l.segments.map((s) => s.text).join(" "));

  it("corta donde ya no entra, sin contar el espacio del final", () => {
    expect(texts({ text: "arroz con pollo asado" })).toEqual(["arroz con", "pollo", "asado"]);
    expect(texts({ text: "0123456789 a" })).toEqual(["0123456789", "a"]);
  });

  it("respeta los renglones vacíos y parte una palabra que no entra", () => {
    expect(texts({ text: "uno\n\ndos" })).toEqual(["uno", "", "dos"]);
    expect(texts({ text: "abcdefghijklm" })).toEqual(["abcdefghij", "klm"]);
  });

  it("numera los pasos y no los renglones vacíos ni los que siguen", () => {
    expect(freeMarkers(["a", "", "b"], "number")).toEqual(["1.", null, "2."]);
    const lines = layoutFreeText(el({ text: "batir los huevos\nhornear", list: "number" }), measure);
    expect(lines.map((l) => l.marker)).toEqual(["1.", null, null, "2."]);
    expect(lines[0]!.segments[0]!.x).toBe(17.5);
  });

  it("alinea y justifica: el último renglón queda como está", () => {
    expect(layoutFreeText(el({ text: "hola", align: "right" }), measure)[0]!.segments[0]!.x).toBe(60);
    expect(layoutFreeText(el({ text: "hola", align: "center" }), measure)[0]!.segments[0]!.x).toBe(30);
    const [first, last] = layoutFreeText(el({ text: "ab cd ef gh", align: "justify" }), measure);
    expect(first!.segments.at(-1)!.x + first!.segments.at(-1)!.width).toBeCloseTo(100);
    expect(last!.segments).toHaveLength(1);
  });
});

it("lo que la letra no tiene se cambia o se va al escribirlo", () => {
  expect(cleanFreeText("⅓ taza 🥑 ½ ñandú\r\n≤ 5 g\t✓")).toBe("1/3 taza  ½ ñandú\n<= 5 g -");
});
