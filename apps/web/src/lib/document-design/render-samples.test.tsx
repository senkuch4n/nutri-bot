// HU-032a (SDD 13.4 / 14.2 / A7.2): muestras de PDF para revisar con poppler y medición de tiempo y RSS.
// Solo corre con DESIGN_PDF_SAMPLES_DIR (carpeta fuera del repo); sin la variable, se saltea.
//   out=$(mktemp -d); DESIGN_PDF_SAMPLES_DIR="$out" npx vitest run apps/web/src/lib/document-design/render-samples.test.tsx
// También sirve en el contenedor de producción (medición del VPS, la corre una persona).
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

const OUT = process.env.DESIGN_PDF_SAMPLES_DIR;
// Las fuentes se leen de <cwd>/public/fonts (como en `next dev` y en el contenedor): cwd = apps/web.
vi.hoisted(() => {
  if (process.env.DESIGN_PDF_SAMPLES_DIR) process.chdir(new URL("../../../", import.meta.url).pathname);
});
vi.mock("server-only", () => ({}));

import sharp from "sharp";
import { CLASSIC_PLAN_DESIGN, MEALS_LAYOUTS, NUMA_PLAN_DESIGN, type DocumentDesignV1 } from "@nutri-bot/core/document-design";
import { renderDesignedPlanPdf, type DesignAssets } from "./render-plan-design";
import { SAMPLE_LONG_PLAN_INPUT, SAMPLE_PLAN_INPUT } from "./sample-plan";
import { BRANDING, ISSUED_AT } from "./test-helpers.test-data";

const ASSET = "ckasset0000000000000000a";

function longDesign(): DocumentDesignV1 {
  const d = structuredClone(CLASSIC_PLAN_DESIGN) as DocumentDesignV1;
  d.theme.fonts = { body: "inter", heading: "lora" };
  d.header = {
    repeat: "everyPage",
    background: "subtle",
    accentRule: false,
    blocks: [
      { id: "long-hdr-logo", type: "logo", heightPt: 32, align: "left" },
      { id: "long-hdr-prof", type: "professional", showTitle: true, showLicense: true, layout: "stacked", sizePt: 10, weight: "medium", color: "accent", align: "right", ifMissing: "showUnavailable" },
    ],
  };
  d.body.blocks.splice(3, 0, { id: "long-body-img", type: "image", assetId: ASSET, widthPct: 60, align: "center", marginTopPt: 12 });
  d.body.blocks.push({ id: "long-body-sign", type: "signature", align: "right", showLicense: true, ifMissing: "showUnavailable" });
  d.footer.blocks[1] = { id: "classic-page0001", type: "pageNumber", format: "long", sizePt: 8, color: "muted", align: "right" };
  return d;
}

async function measure<T>(fn: () => Promise<T>, runs: number): Promise<{ result: T; times: number[]; peakRssMB: number }> {
  let peak = process.memoryUsage().rss;
  const timer = setInterval(() => (peak = Math.max(peak, process.memoryUsage().rss)), 10);
  const times: number[] = [];
  let result!: T;
  try {
    for (let i = 0; i < runs; i++) {
      const t0 = performance.now();
      result = await fn();
      times.push(Math.round(performance.now() - t0));
      peak = Math.max(peak, process.memoryUsage().rss);
    }
  } finally {
    clearInterval(timer);
  }
  return { result, times, peakRssMB: Math.round(peak / 1e6) };
}

describe.runIf(OUT)("muestras de PDF (HU-032a)", () => {
  it("escribe clasico-corto.pdf, diseno-largo.pdf y numa-largo.pdf y mide tiempos", async () => {
    const logo = await sharp({ create: { width: 120, height: 60, channels: 3, background: { r: 71, g: 120, b: 99 } } }).png().toBuffer();
    const image = await sharp({ create: { width: 600, height: 200, channels: 3, background: { r: 230, g: 200, b: 120 } } }).png().toBuffer();
    const branding = { ...BRANDING, logo: { data: logo, mimeType: "image/png" } };
    const assets: DesignAssets = new Map([[ASSET, { data: image, mimeType: "image/png", width: 600, height: 200 }]]);
    const baseRss = Math.round(process.memoryUsage().rss / 1e6);

    const short = await measure(() => renderDesignedPlanPdf(structuredClone(CLASSIC_PLAN_DESIGN), { ...SAMPLE_PLAN_INPUT, issuedAt: ISSUED_AT }, branding, new Map()), 4);
    const long = await measure(() => renderDesignedPlanPdf(longDesign(), { ...SAMPLE_LONG_PLAN_INPUT, issuedAt: ISSUED_AT }, branding, assets), 4);
    const numa = await measure(() => renderDesignedPlanPdf(NUMA_PLAN_DESIGN, { ...SAMPLE_LONG_PLAN_INPUT, issuedAt: ISSUED_AT }, branding, new Map()), 4);
    fs.writeFileSync(path.join(OUT!, "numa-corto.pdf"), await renderDesignedPlanPdf(NUMA_PLAN_DESIGN, { ...SAMPLE_PLAN_INPUT, issuedAt: ISSUED_AT }, BRANDING, new Map()));

    fs.writeFileSync(path.join(OUT!, "clasico-corto.pdf"), short.result);
    fs.writeFileSync(path.join(OUT!, "diseno-largo.pdf"), long.result);
    fs.writeFileSync(path.join(OUT!, "numa-largo.pdf"), numa.result);
    const report = {
      node: process.version,
      baseRssMB: baseRss,
      clasicoCorto: { msColdThenWarm: short.times, bytes: short.result.length, peakRssMB: short.peakRssMB },
      disenoLargo: { msColdThenWarm: long.times, bytes: long.result.length, peakRssMB: long.peakRssMB },
      numaLargo: { msColdThenWarm: numa.times, bytes: numa.result.length, peakRssMB: numa.peakRssMB },
    };
    fs.writeFileSync(path.join(OUT!, "medicion.json"), JSON.stringify(report, null, 2));
    console.info(`[design-samples] ${JSON.stringify(report)}`);
    for (const b of [short.result, long.result, numa.result]) expect(b.subarray(0, 5).toString()).toBe("%PDF-");
  }, 180_000);

  it.each(MEALS_LAYOUTS)("escribe las comidas en forma %s, con el plan corto y el largo", async (layout) => {
    const d = structuredClone(CLASSIC_PLAN_DESIGN) as DocumentDesignV1;
    for (const b of d.body.blocks) if (b.type === "meals") b.layout = layout;
    for (const [name, input] of [["corto", SAMPLE_PLAN_INPUT], ["largo", SAMPLE_LONG_PLAN_INPUT]] as const) {
      const pdf = await renderDesignedPlanPdf(d, { ...input, issuedAt: ISSUED_AT }, BRANDING, new Map());
      fs.writeFileSync(path.join(OUT!, `comidas-${layout}-${name}.pdf`), pdf);
    }
  }, 60_000);
});
