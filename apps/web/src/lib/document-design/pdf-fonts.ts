// HU-032a (D9 / Q5, SDD 7.4): familias de los diseños de PDF. Inter es la de pdf-common.tsx (no se
// registra dos veces); Lora, Nunito y Merriweather (OFL-1.1, .woff latin de @fontsource v5 en
// public/fonts) se registran una sola vez, al primer uso. Si falta un archivo, esa familia cae a
// Helvetica (como pdf-common): el PDF nunca deja de generarse por una fuente. Sin "server-only": lo
// usan los tests; solo lo importan módulos de servidor (usa node:fs).
import fs from "node:fs";
import path from "node:path";
import { Font } from "@react-pdf/renderer";
import type { DesignFontId, DesignWeight } from "@nutri-bot/core/document-design";
import { FONT_FAMILY } from "@/lib/pdf-common";

const FONT_DIR = path.join(process.cwd(), "public/fonts");

/** Peso real del archivo para cada peso del contrato (Merriweather no tiene 500/600: 400/400/700). */
const WEIGHTS: Record<DesignFontId, Record<DesignWeight, number>> = {
  inter: { regular: 400, medium: 500, bold: 600 },
  lora: { regular: 400, medium: 500, bold: 600 },
  nunito: { regular: 400, medium: 500, bold: 600 },
  merriweather: { regular: 400, medium: 400, bold: 700 },
};

const EXTRA_FAMILIES: Record<Exclude<DesignFontId, "inter">, { family: string; prefix: string; weights: number[] }> = {
  lora: { family: "NumaLora", prefix: "lora", weights: [400, 500, 600] },
  nunito: { family: "NumaNunito", prefix: "nunito", weights: [400, 500, 600] },
  merriweather: { family: "NumaMerriweather", prefix: "merriweather", weights: [400, 700] },
};

let registered: Record<DesignFontId, string> | null = null;

function registerAll(): Record<DesignFontId, string> {
  const out: Record<DesignFontId, string> = { inter: FONT_FAMILY, lora: "Helvetica", nunito: "Helvetica", merriweather: "Helvetica" };
  const missing: string[] = [];
  for (const [id, f] of Object.entries(EXTRA_FAMILIES) as [Exclude<DesignFontId, "inter">, (typeof EXTRA_FAMILIES)["lora"]][]) {
    const sources = f.weights.map((w) => ({ src: path.join(FONT_DIR, `${f.prefix}-latin-${w}-normal.woff`), fontWeight: w }));
    if (!sources.every((s) => fs.existsSync(s.src))) {
      missing.push(id);
      continue;
    }
    Font.register({ family: f.family, fonts: sources });
    out[id] = f.family;
  }
  // Un solo aviso (sección 15 de la SDD: verificar en el contenedor que no cae a Helvetica).
  if (missing.length) console.error(`[design] fonts_missing families=${missing.join(",")}`);
  return out;
}

/** Familia registrada para una fuente del contrato (registra la primera vez). */
export function designFontFamily(id: DesignFontId): string {
  registered ??= registerAll();
  return registered[id];
}

/** fontWeight numérico para react-pdf. */
export function designFontWeight(id: DesignFontId, weight: DesignWeight): number {
  return WEIGHTS[id][weight];
}
