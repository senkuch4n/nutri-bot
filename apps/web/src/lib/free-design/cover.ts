// Muestra de lo que se puede hacer en un lienzo libre, para elegirlo al crear. No es con lo que se empieza: arranca en blanco.
import type { FreeElement, FreePage } from "@nutri-bot/core/document-design";

const box = (id: string, x: number, y: number, w: number, h: number, rotation = 0) => ({ id: `muestra-${id}`, x, y, w, h, rotation, opacity: 1 });
const ink = "#14352A" as const;
const text = { type: "text", underline: false, color: ink, letterSpacing: 0 } as const;

const elements: FreeElement[] = [
  { ...box("mancha", 330, 250, 330, 330, 20), type: "shape", shape: "blob", fill: "#E9A15B", stroke: null, strokeWidth: 1, radius: 0 },
  { ...box("hoja", 400, 190, 150, 190, 25), type: "shape", shape: "leaf", fill: "#3F7D4E", stroke: null, strokeWidth: 1, radius: 0 },
  { ...text, ...box("titulo", 48, 50, 470, 176), text: "Ensalada tibia de verano", font: "notoSans", size: 76, bold: true, align: "left", lineHeight: 1, list: "none" },
  { ...box("papel", 44, 330, 320, 460, -2), type: "paper", paper: "lined", color: "#FFFFFF", lineColor: "#C9BFE0", marginColor: "#C77FC4", gap: 38, shadow: true },
  { ...box("cinta", 120, 312, 150, 42, -4), type: "paper", paper: "tape", color: "#9CCDBF", lineColor: "#7FB3A2", marginColor: null, gap: 22, shadow: false },
  { ...text, ...box("lista", 92, 395, 270, 300, -2), text: "Rúcula\nTomates asados\nQueso fresco\nNueces", font: "caveat", size: 38, bold: true, align: "left", lineHeight: 1, list: "bullet" },
];

export const FREE_COVER: FreePage = { id: "muestra-hoja", background: { color: "#EDE5D8", texture: "paper", assetId: null }, elements };
