// Muestras para comparar a ojo la pantalla con el PDF. Solo corre con DESIGN_PDF_SAMPLES_DIR (fuera del repo).
import fs from "node:fs";
import path from "node:path";
import { expect, it, vi } from "vitest";

const OUT = process.env.DESIGN_PDF_SAMPLES_DIR;
vi.hoisted(() => {
  if (process.env.DESIGN_PDF_SAMPLES_DIR) process.chdir(new URL("../../../", import.meta.url).pathname);
});
vi.mock("server-only", () => ({}));

import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { FreeStaticPage } from "@/components/free-designer/free-page";
import { renderFreeDesignPdf } from "./free-pdf";
import { EVERYTHING, RECIPE_SHEET, SHEET_FOOD, SHEET_LOGO, SHEET_ROLLS } from "./sample.test-data";

const blobs = (w: number, h: number, colors: string[]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${Array.from({ length: 60 }, (_, i) => {
    const [x, y] = [(w * (15 + ((i * 37) % 70))) / 100, (h * (18 + ((i * 53) % 64))) / 100];
    return `<ellipse cx="${x}" cy="${y}" rx="${w * 0.13}" ry="${h * 0.06}" transform="rotate(${i * 47} ${x} ${y})" fill="${colors[i % colors.length]}"/>`;
  }).join("")}</svg>`;

it.skipIf(!OUT)("ficha y muestrario: HTML y PDF", async () => {
  const assets = new Map<string, { data: Buffer; mimeType: string; width: number; height: number }>(
    await Promise.all(
      ([[SHEET_ROLLS, 1000, 700, ["#3f6b2c", "#5b8a3a", "#e9862f", "#f2c14e"]], [SHEET_FOOD, 760, 1040, ["#c98a3c", "#2f6b34", "#e8672b", "#f0b93a"]], [SHEET_LOGO, 600, 300, ["#8a6a21", "#7a1f45"]]] as const).map(async ([id, width, height, colors]) => {
        const data = await sharp(Buffer.from(blobs(width, height, [...colors]))).png().toBuffer();
        return [id, { data, mimeType: "image/png", width, height }] as const;
      }),
    ),
  );
  const css = fs.readFileSync("src/components/free-designer/free-fonts.css", "utf8").replaceAll("/fonts/", `file://${process.cwd()}/public/fonts/`);
  for (const [name, design] of [["ficha", RECIPE_SHEET], ["todo", EVERYTHING]] as const) {
    const t = performance.now();
    const pdf = await renderFreeDesignPdf(design, name, assets);
    console.log(name, Math.round(performance.now() - t), "ms", Math.round(pdf.length / 1024), "KB");
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    fs.writeFileSync(path.join(OUT!, `${name}.pdf`), pdf);
    const html = design.pages.map((page) => renderToStaticMarkup(<FreeStaticPage page={page} src={(id) => `data:image/png;base64,${assets.get(id)!.data.toString("base64")}`} />)).join("");
    fs.writeFileSync(path.join(OUT!, `${name}.html`), `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0}${css}</style>${html}`);
  }
}, 60_000);
