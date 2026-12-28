// HU-032a (SDD 13.4): renderer de diseños. Árbol de textos (sin renderizar) y buffer real.
import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";

vi.mock("server-only", () => ({}));
import {
  CLASSIC_PLAN_DESIGN,
  blankPlanDesign,
  createBlock,
  type DocumentDesignV1,
  type MealsBlock,
  type ProfessionalBlock,
} from "@nutri-bot/core/document-design";
import { PlanDocument } from "@/lib/plan-pdf";
import { planItemLabel, planItemQuantityText } from "@/lib/plan-pdf-text";
import { DesignRenderError } from "./design-render-error";
import { DesignedPlanDocument, designPdfRenderer, renderDesignedPlanPdf, type DesignAssets } from "./render-plan-design";
import { SAMPLE_LONG_PLAN_INPUT, SAMPLE_PLAN_INPUT } from "./sample-plan";
import { BRANDING, ISSUED_AT, SAMPLE_INPUT, texts } from "./test-helpers.test-data";

const classic = () => structuredClone(CLASSIC_PLAN_DESIGN) as DocumentDesignV1;
const tree = (design: DocumentDesignV1, over: Partial<typeof BRANDING> = {}, input = SAMPLE_INPUT, assets: DesignAssets = new Map()) =>
  texts(DesignedPlanDocument({ design, input, branding: { ...BRANDING, ...over }, assets }));

const ASSET = "ckasset0000000000000000a";
function withImage(): DocumentDesignV1 {
  const d = blankPlanDesign();
  d.body.blocks.push({ id: "body-image1", type: "image", assetId: ASSET, widthPct: 50, align: "center", marginTopPt: 0 });
  return d;
}
const pngAsset = async (w = 30, h = 20) => ({
  data: await sharp({ create: { width: w, height: h, channels: 3, background: { r: 10, g: 120, b: 80 } } }).png().toBuffer(),
  mimeType: "image/png",
  width: w,
  height: h,
});

const renderToBuffer = vi.spyOn(designPdfRenderer, "renderToBuffer");
beforeEach(() => {
  renderToBuffer.mockClear();
});
/** Textos visibles (un <Text render> de número de página no tiene hijos en el árbol). */
const visible = (out: string[]) => out.filter((t) => t !== "");

describe("DesignedPlanDocument: árbol", () => {
  it("el orden de los bloques es el del diseño", () => {
    const d = classic();
    const out = tree(d);
    expect(out.indexOf("Plan de alimentación de ejemplo")).toBeLessThan(out.indexOf("Paciente: Paciente de ejemplo"));
    expect(out.indexOf("Paciente: Paciente de ejemplo")).toBeLessThan(out.indexOf("Generado el 27/11/2026"));
    expect(out.indexOf("Generado el 27/11/2026")).toBeLessThan(out.indexOf("Desayuno · Todos los días"));
    expect(out.indexOf("Recomendaciones")).toBeLessThan(out.indexOf("Notas"));
    // Invertido: el paciente arriba del título.
    const [title, patient, ...rest] = d.body.blocks;
    d.body.blocks = [patient!, title!, ...rest];
    const swapped = tree(d);
    expect(swapped.indexOf("Paciente: Paciente de ejemplo")).toBeLessThan(swapped.indexOf("Plan de alimentación de ejemplo"));
  });

  it("cabecera (profesional) y pie (texto por defecto sin 'NutriBot') presentes", () => {
    const out = tree(classic());
    expect(out[0]).toBe("Lic. Laura Gómez");
    expect(visible(out).at(-1)).toBe("Generado el 27/11/2026");
    expect(out.some((t) => t.includes("NutriBot"))).toBe(false);
    expect(visible(tree(classic(), { footerText: "Consultorio de ejemplo · instagram.com/x" })).at(-1)).toBe("Consultorio de ejemplo · instagram.com/x");
  });

  it("'Comidas del plan' con showTotals: false no muestra totales", () => {
    expect(tree(classic())).toContain("Promedio diario");
    const d = classic();
    const meals = d.body.blocks.find((b) => b.type === "meals")!;
    Object.assign(meals, { showTotals: false });
    expect(tree(d)).not.toContain("Promedio diario");
  });

  it("showQuantities y showNotes: false ocultan cantidades y notas", () => {
    const d = classic();
    Object.assign(d.body.blocks.find((b) => b.type === "meals")!, { showQuantities: false, showNotes: false });
    const out = tree(d);
    expect(out).not.toContain("1½ tazas (270 g)");
    expect(out).not.toContain("Sin sal");
    expect(out).toContain("Almendras");
  });

  it.each(["editorial", "cards", "week"] as const)("comidas en forma %s: mismos ítems y cantidades que la lista, y respeta Mostrar", (layout) => {
    const styled = (over: Partial<MealsBlock> = {}) => {
      const d = classic();
      for (const b of d.body.blocks) if (b.type === "meals") Object.assign(b, { layout }, over);
      return tree(d);
    };
    const out = styled();
    for (const meal of SAMPLE_INPUT.meals) {
      expect(out).toContain(meal.name);
      for (const item of meal.items) {
        const [name, quantity] = [item.recipe?.name ?? planItemLabel(item), item.recipe ? "" : planItemQuantityText(item)];
        const count = (t: string) => out.filter((x) => x === t).length;
        expect(count(name)).toBe(SAMPLE_INPUT.meals.flatMap((m) => m.items).filter((i) => (i.recipe?.name ?? planItemLabel(i)) === name).length);
        if (quantity) expect(count(quantity)).toBeGreaterThan(0);
      }
    }
    expect(out).toContain("Promedio diario");
    const bare = styled({ showQuantities: false, showNotes: false, showTotals: false });
    for (const hidden of ["40 g", "Sin sal", "Promedio diario"]) expect(bare).not.toContain(hidden);
  });

  it("todo texto del cuerpo con tamaño propio lleva su interlineado (heredado saldría del tamaño del padre)", () => {
    const d = classic();
    d.body.blocks.push(createBlock("text", "body-text-1") as never);
    const missing: string[] = [];
    const walk = (node: unknown, inherited: boolean): void => {
      if (Array.isArray(node)) return node.forEach((n) => walk(n, inherited));
      if (!node || typeof node !== "object" || !("props" in node)) return;
      const el = node as { type: unknown; props: Record<string, unknown> };
      if (typeof el.type === "function") return walk((el.type as (p: unknown) => unknown)(el.props), inherited);
      const style = (el.props.style ?? {}) as { fontSize?: number; lineHeight?: number };
      const inside = inherited || style.lineHeight !== undefined;
      if (el.type === "TEXT" && inherited && style.fontSize !== undefined && style.lineHeight === undefined) missing.push(JSON.stringify(el.props.children));
      if (style.lineHeight !== undefined) expect(style.fontSize, "lineHeight sin fontSize se calcula sobre 18 pt").toBeDefined();
      walk(el.props.children, inside);
    };
    walk(DesignedPlanDocument({ design: d, input: SAMPLE_INPUT, branding: BRANDING, assets: new Map() }), false);
    expect(missing).toEqual([]);
  });

  it("paridad de ítems y cantidades con el PDF legacy para el mismo plan", () => {
    const strings = new Set(
      SAMPLE_PLAN_INPUT.meals.flatMap((m) => m.items.flatMap((i) => (i.recipe ? [i.recipe.name] : [planItemLabel(i), planItemQuantityText(i)]))).filter(Boolean),
    );
    const legacy = texts(
      PlanDocument({
        input: { ...SAMPLE_PLAN_INPUT, professionalName: "Lic. Laura Gómez", logo: null, accentColor: null, footerText: null },
      }),
    ).filter((t) => strings.has(t));
    const designed = tree(classic()).filter((t) => strings.has(t));
    expect(designed).toEqual(legacy);
    expect(designed).toContain("1½ tazas (270 g)");
    expect(designed).toContain("40 g");
  });

  it("matrícula faltante: sin línea con 'hide', 'No disponible' con showUnavailable; nunca '0'", () => {
    const d = blankPlanDesign();
    d.body.blocks = [{ ...(createBlock("professional", "body-prof-1") as ProfessionalBlock), showLicense: true, ifMissing: "hide" }];
    const sin = { licenseNumber: null } as const;
    expect(tree(d, { professional: { ...BRANDING.professional, ...sin } })).toEqual(["Lic. Laura Gómez"]);
    (d.body.blocks[0] as { ifMissing: string }).ifMissing = "showUnavailable";
    const out = tree(d, { professional: { ...BRANDING.professional, ...sin } });
    expect(out).toEqual(["Lic. Laura Gómez", "No disponible"]);
    expect(out).not.toContain("0");
    expect(tree(d)).toEqual(["Lic. Laura Gómez", "M.N. 00000"]);
  });

  it("firma sin imagen: oculta con 'hide'; línea y aclaración con showUnavailable", () => {
    const d = blankPlanDesign();
    d.body.blocks = [createBlock("signature", "body-sign-1") as never];
    expect(tree(d)).toEqual([]);
    (d.body.blocks[0] as { ifMissing: string }).ifMissing = "showUnavailable";
    expect(tree(d)).toEqual(["Lic. Laura Gómez", "M.N. 00000"]);
  });

  it("textos del plan seleccionados y notas faltantes", () => {
    const d = blankPlanDesign();
    d.body.blocks = [
      { id: "body-sect-1", type: "planSections", mode: "selected", titles: ["reemplazos"], titleStyle: "accent", ifMissing: "hide", marginTopPt: 0 },
      { id: "body-note-1", type: "planNotes", title: "Notas", ifMissing: "showUnavailable", marginTopPt: 0 },
    ];
    const out = tree(d, {}, { ...SAMPLE_INPUT, planNotes: null });
    expect(out).toContain("Reemplazos");
    expect(out).not.toContain("Recomendaciones");
    expect(out.slice(-2)).toEqual(["Notas", "No disponible"]);
  });
});

describe("renderDesignedPlanPdf", () => {
  it("plan largo: A4, 10 o más páginas y todos los nombres de comida e ítems en el árbol", async () => {
    const d = classic();
    d.header.repeat = "everyPage";
    d.header.background = "subtle";
    const t0 = performance.now();
    const buffer = await renderDesignedPlanPdf(d, { ...SAMPLE_LONG_PLAN_INPUT, issuedAt: ISSUED_AT }, BRANDING, new Map());
    const ms = Math.round(performance.now() - t0);
    const raw = buffer.toString("latin1");
    expect(raw.startsWith("%PDF-")).toBe(true);
    // pdfkit escribe el A4 como 595.280029 × 841.890015 (595.28 × 841.89 pt).
    expect(raw).toMatch(/\/MediaBox \[0 0 595\.28\d* 841\.89\d*\]/);
    const pages = raw.match(/\/Type \/Page\b(?!s)/g)?.length ?? 0;
    expect(pages).toBeGreaterThanOrEqual(10);
    const out = tree(d, {}, { ...SAMPLE_LONG_PLAN_INPUT, issuedAt: ISSUED_AT });
    for (const m of SAMPLE_LONG_PLAN_INPUT.meals) {
      expect(out).toContain(m.name);
      for (const i of m.items) expect(out).toContain(i.recipe ? i.recipe.name : planItemLabel(i));
    }
    console.info(`[design-test] long plan pages=${pages} ms=${ms} bytes=${buffer.length}`);
  }, 60_000);

  it("con imagen válida renderiza", async () => {
    const assets: DesignAssets = new Map([[ASSET, await pngAsset()]]);
    const buffer = await renderDesignedPlanPdf(withImage(), SAMPLE_INPUT, BRANDING, assets);
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(renderToBuffer).toHaveBeenCalledTimes(1);
  }, 30_000);

  it.each([
    ["content_invalid", () => ({ design: { schemaVersion: 1 }, assets: new Map() })],
    ["asset_missing", () => ({ design: withImage(), assets: new Map() })],
  ] as const)("%s → DesignRenderError antes de renderizar", async (reason, setup) => {
    const { design, assets } = setup();
    await expect(renderDesignedPlanPdf(design, SAMPLE_INPUT, BRANDING, assets as DesignAssets)).rejects.toMatchObject({
      name: "DesignRenderError",
      reason,
    });
    expect(renderToBuffer).not.toHaveBeenCalled();
  });

  it("mime inválido o bytes que no coinciden → asset_unreadable antes de renderizar", async () => {
    const good = await pngAsset();
    const cases: DesignAssets[] = [
      new Map([[ASSET, { ...good, mimeType: "image/webp" }]]),
      new Map([[ASSET, { ...good, mimeType: "image/jpeg" }]]),
      new Map([[ASSET, { ...good, width: 31 }]]),
      new Map([[ASSET, { ...good, data: Buffer.concat([good.data.subarray(0, 8), Buffer.from("garbage".repeat(10))]) }]]),
    ];
    for (const assets of cases) {
      const err = await renderDesignedPlanPdf(withImage(), SAMPLE_INPUT, BRANDING, assets).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(DesignRenderError);
      expect((err as DesignRenderError).reason).toBe("asset_unreadable");
    }
    expect(renderToBuffer).not.toHaveBeenCalled();
  });

  it("una excepción de react-pdf → render_exception", async () => {
    renderToBuffer.mockRejectedValueOnce(new Error("boom"));
    await expect(renderDesignedPlanPdf(classic(), SAMPLE_INPUT, BRANDING, new Map())).rejects.toMatchObject({ reason: "render_exception" });
  });
});
