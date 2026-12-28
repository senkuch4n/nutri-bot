// HU-032a-2 (SDD 8.3): el lienzo HTML dice lo mismo que el PDF (textos de ítems compartidos) y respeta
// los interruptores de "Comidas del plan". Render estático, sin DOM.
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CLASSIC_PLAN_DESIGN, type DocumentDesignV1, type MealsBlock } from "@nutri-bot/core/document-design";
import { planItemQuantityText } from "@/lib/plan-pdf-text";
import { SAMPLE_PLAN_INPUT } from "@/lib/document-design/sample-plan";
import { CanvasStaticPage, canvasContext, type CanvasBranding } from "./canvas-blocks";

const BRANDING: CanvasBranding = {
  professional: { title: "Lic.", name: "Laura Gómez", licenseNumber: null },
  accentColor: "#2F7D5B",
  footerText: null,
  hasLogo: false,
  hasSignature: false,
  timeZone: "America/Argentina/Buenos_Aires",
};
const ISSUED = new Date("2026-11-28T02:30:00Z");

function html(design: DocumentDesignV1, branding = BRANDING): string {
  const ctx = canvasContext({ design, input: SAMPLE_PLAN_INPUT, issuedAt: ISSUED, branding, assets: new Map(), scale: 1 });
  return renderToStaticMarkup(<CanvasStaticPage ctx={ctx} />).replace(/&#x27;/g, "'");
}
const classic = () => structuredClone(CLASSIC_PLAN_DESIGN) as DocumentDesignV1;
const meals = (d: DocumentDesignV1) => d.body.blocks.find((b): b is MealsBlock => b.type === "meals")!;

describe("CanvasStaticPage (Clásico + paciente de ejemplo)", () => {
  it("shows the sample plan, patient and professional", () => {
    const out = html(classic());
    expect(out).toContain(SAMPLE_PLAN_INPUT.planTitle);
    expect(out).toContain("Paciente: Paciente de ejemplo");
    expect(out).toContain("Lic. Laura Gómez");
    expect(out).toContain("Desayuno · Todos los días");
    expect(out).toContain("Elegí una:");
    expect(out).toContain("1 / 2");
    expect(out).not.toContain("NutriBot");
  });

  it("uses the same quantity texts as the PDF", () => {
    const out = html(classic());
    for (const meal of SAMPLE_PLAN_INPUT.meals) {
      for (const item of meal.items) {
        const q = planItemQuantityText(item);
        if (q && !item.recipe) expect(out).toContain(q);
      }
    }
  });

  it("hides totals and quantities when the meals switches are off", () => {
    const withAll = html(classic());
    expect(withAll).toContain("Promedio diario");
    const d = classic();
    Object.assign(meals(d), { showTotals: false, showQuantities: false });
    const out = html(d);
    expect(out).not.toContain("Promedio diario");
    expect(out).not.toContain("40 g");
  });

  it.each(["editorial", "cards", "week"] as const)("draws the %s look with every item and quantity", (layout) => {
    const d = classic();
    meals(d).layout = layout;
    const out = html(d);
    for (const meal of SAMPLE_PLAN_INPUT.meals) {
      expect(out).toContain(meal.name);
      for (const item of meal.items) {
        const q = planItemQuantityText(item);
        if (q && !item.recipe) expect(out).toContain(q);
      }
    }
  });

  it("uses the accent from settings", () => {
    expect(html(classic())).toContain("#2F7D5B");
  });

  it("never prints a 0 for a missing license", () => {
    const d = classic();
    const pro = d.header.blocks.find((b) => b.type === "professional")!;
    Object.assign(pro, { showLicense: true, ifMissing: "showUnavailable" });
    const out = html(d);
    expect(out).toContain("No disponible");
  });
});
