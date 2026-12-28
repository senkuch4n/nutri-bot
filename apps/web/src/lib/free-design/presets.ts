// Con qué arranca cada cosa que se agrega al lienzo.
import { FREE_PAGE, type FreeElement, type FreePaperKind, type FreeShapeKind, type FreeText, type HexColor } from "@nutri-bot/core/document-design";

/** Un elemento sin lugar todavía: el editor le pone identidad y posición. */
export type FreeDraft = FreeElement extends infer T ? (T extends FreeElement ? Omit<T, "id" | "x" | "y"> : never) : never;

const base = { rotation: 0, opacity: 1 };
export const INK: HexColor = "#1D2B24";

export const textDraft = (value: string, w: number, over: Partial<FreeText>): Omit<FreeText, "id" | "x" | "y"> => {
  const el = { ...base, type: "text" as const, text: value, font: "notoSans" as const, size: 14, bold: false, underline: false, color: INK, align: "left" as const, lineHeight: 1.4, letterSpacing: 0, list: "none" as const, ...over };
  return { ...el, w, h: value.split("\n").length * el.size * el.lineHeight };
};

export const TEXT_PRESETS: readonly { key: string; label: string; draft: FreeDraft & { type: "text" } }[] = (
  [
    ["title", "Título", textDraft("Título", 380, { size: 44, bold: true, lineHeight: 1.05 })],
    ["subtitle", "Subtítulo", textDraft("Subtítulo", 280, { size: 22, bold: true, lineHeight: 1.25 })],
    ["body", "Texto", textDraft("Escribí algo", 260, {})],
    ["hand", "A mano", textDraft("A mano", 220, { font: "caveat", size: 32, bold: true, lineHeight: 1.1 })],
    ["bullets", "Lista", textDraft("Primer ingrediente\nSegundo ingrediente\nTercer ingrediente", 260, { list: "bullet", lineHeight: 1.57 })],
    ["steps", "Pasos", textDraft("Primer paso\nSegundo paso\nTercer paso", 300, { list: "number", lineHeight: 1.57 })],
  ] as const
).map(([key, label, draft]) => ({ key, label, draft: draft as FreeDraft & { type: "text" } }));

export const PAPER_LABEL: Record<FreePaperKind, string> = { lined: "Renglones", grid: "Cuadriculada", dots: "Punteada", note: "Con marco", torn: "Arrancada", tape: "Cinta" };
export const SHAPE_LABEL: Record<FreeShapeKind, string> = { rect: "Rectángulo", ellipse: "Círculo", triangle: "Triángulo", star: "Estrella", heart: "Corazón", leaf: "Hoja", arrow: "Flecha", blob: "Mancha" };
export const LINE_LABEL = { solid: "Continua", dashed: "Cortada", dotted: "Punteada" } as const;

export function paperDraft(paper: FreePaperKind): FreeDraft & { type: "paper" } {
  if (paper === "tape") return { ...base, rotation: -3, opacity: 0.85, type: "paper", paper, w: 130, h: 34, color: "#9CCDBF", lineColor: "#7FB3A2", marginColor: null, gap: 22, shadow: false };
  return { ...base, type: "paper", paper, w: 300, h: 340, color: "#FFFFFF", lineColor: paper === "note" ? "#7FB3A2" : "#C9BFE0", marginColor: paper === "lined" ? "#C77FC4" : null, gap: 22, shadow: true };
}

export function shapeDraft(shape: FreeShapeKind, color: HexColor): FreeDraft & { type: "shape" } {
  return { ...base, type: "shape", shape, w: shape === "arrow" ? 170 : 150, h: shape === "arrow" ? 90 : 150, fill: color, stroke: null, strokeWidth: 2, radius: shape === "rect" ? 12 : 0 };
}

export function lineDraft(dash: "solid" | "dashed" | "dotted"): FreeDraft & { type: "line" } {
  return { ...base, type: "line", w: 260, h: dash === "dotted" ? 4 : 2, color: INK, dash };
}

/** Entra entera y sin ocupar más de media hoja. */
export function imageDraft(asset: { id: string; width: number; height: number }): FreeDraft & { type: "image" } {
  const k = Math.min((FREE_PAGE.width * 0.5) / asset.width, (FREE_PAGE.height * 0.4) / asset.height);
  return { ...base, type: "image", assetId: asset.id, w: Math.max(4, asset.width * k), h: Math.max(4, asset.height * k), radius: 0, flip: false };
}

export function elementLabel(el: FreeElement): string {
  switch (el.type) {
    case "text":
      return el.text.trim().replace(/\s+/g, " ").slice(0, 60) || "Texto";
    case "image":
      return "Imagen";
    case "shape":
      return SHAPE_LABEL[el.shape];
    case "line":
      return "Línea";
    case "paper":
      return el.paper === "tape" ? "Cinta" : `Papel: ${PAPER_LABEL[el.paper].toLowerCase()}`;
  }
}
