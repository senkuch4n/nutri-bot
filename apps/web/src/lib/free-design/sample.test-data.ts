// La ficha que mostró Leo (receta sobre papel, con recortes encimados), armada con lo que se puede poner a mano en el lienzo.
import { FREE_FONT_IDS, type FreeDesign, type FreeElement, type FreeText } from "@nutri-bot/core/document-design";

export const SHEET_ROLLS = "ckasset0000000000000000a";
export const SHEET_FOOD = "ckasset0000000000000000b";
export const SHEET_LOGO = "ckasset0000000000000000c";

const box = (id: string, x: number, y: number, w: number, h: number, rotation = 0) => ({ id: `ficha-${id}`, x, y, w, h, rotation, opacity: 1 });
const text = (b: ReturnType<typeof box>, value: string, over: Partial<FreeText> = {}): FreeElement => ({
  ...b, type: "text", text: value, font: "notoSans", size: 15, bold: false, underline: false, color: "#12291F", align: "left", lineHeight: 1.45, letterSpacing: 0, list: "none", ...over,
});

export const RECIPE_SHEET: FreeDesign = {
  schemaVersion: 1,
  kind: "FREE",
  pages: [
    {
      id: "ficha-hoja-1",
      background: { color: "#EDE5D8", texture: "paper", assetId: null },
      elements: [
        text(box("titulo", 175, 18, 404, 152), "Rollos de acelga con pechuga de pollo", { size: 45, bold: true, align: "right", lineHeight: 0.96, letterSpacing: -0.5 }),
        { ...box("nota", 18, 116, 262, 262), type: "paper", paper: "note", color: "#FBFAF7", lineColor: "#7FB3A2", marginColor: null, gap: 22, shadow: true },
        { ...box("cinta", 92, 96, 118, 40, -2.5), opacity: 0.85, type: "paper", paper: "tape", color: "#9CCDBF", lineColor: "#7FB3A2", marginColor: null, gap: 22, shadow: false },
        text(box("ingr", 66, 100, 160, 30), "Ingredientes:", { size: 21, align: "center" }),
        text(box("lista", 38, 146, 226, 196), "3 hojas grandes de acelga\n¼ taza de grano de elote\n¼ taza de zanahoria rallada\n200 g de pechuga de pollo sin hueso aplanada\n1 cucharadita de aceite de canola\nSal y pimienta", { size: 14.5, list: "bullet", align: "justify" }),
        { ...box("hoja", 156, 330, 424, 372), type: "paper", paper: "lined", color: "#FFFFFF", lineColor: "#C9BFE0", marginColor: "#C77FC4", gap: 21.5, shadow: true },
        text(box("inst", 202, 336, 200, 30), "Instrucciones:", { size: 20, bold: true }),
        text(box("pasos", 180, 392, 372, 258), "Lava las acelgas. Reserva.\nRalla la zanahoria. Reserva.\nAsa las pechugas en una sartén con el aceite, agregando sal y pimienta al gusto.\nEn un plato, coloca las hojas de acelga aplanadas y agrega aceite.\nColoca la pechuga de pollo encima y la zanahoria y el elote mezclados.\nEnrolla con las acelgas por fuera.\nEn una sartén, agrega aceite y cocina el rollo de acelga.", { size: 14.5, list: "number", lineHeight: 1.483 }),
        text(box("fin", 400, 660, 110, 32), "Disfruta", { size: 21, bold: true, lineHeight: 1.4 }),
        { ...box("rollos", 300, 148, 300, 210, 4), type: "image", assetId: SHEET_ROLLS, radius: 0, flip: false },
        { ...box("comida", -40, 440, 190, 260), type: "image", assetId: SHEET_FOOD, radius: 0, flip: false },
        { ...box("franja", 0, 703, 595.28, 126), type: "shape", shape: "rect", fill: "#FFFFFF", stroke: null, strokeWidth: 1, radius: 0 },
        { ...box("banda", 0, 829, 595.28, 13), type: "shape", shape: "rect", fill: "#8A6A21", stroke: null, strokeWidth: 1, radius: 0 },
        { ...box("logo", 150, 722, 150, 75), type: "image", assetId: SHEET_LOGO, radius: 0, flip: false },
        { ...box("separa", 285, 760, 60, 1.2, 90), type: "line", color: "#8A6A21", dash: "solid" },
      ],
    },
  ],
};

/** Todo lo demás que se puede poner: letras, papeles, formas, líneas y giros. */
export const EVERYTHING: FreeDesign = {
  schemaVersion: 1,
  kind: "FREE",
  pages: [
    {
      id: "todo-hoja-1",
      background: { color: "#F4F1EA", texture: "linen", assetId: null },
      elements: FREE_FONT_IDS.flatMap((font, i): FreeElement[] => [
        text(box(`f-${font}`, 24, 20 + i * 66, 265, 60), "Desayuno rico y fácil: avena, yogur y ⅓ de banana – ¡listo en 5 minutos! Ñandú, pingüino", { font, size: 13, lineHeight: 1.3, underline: i % 3 === 0, align: (["left", "center", "right", "justify"] as const)[i % 4] }),
        text(box(`b-${font}`, 305, 20 + i * 66, 265, 60), "Almuerzo semi-completo, sin apuro: fibra + proteína + verduras frescas de estación", { font, bold: true, size: 15, lineHeight: 1.15, letterSpacing: i % 2 ? 0.6 : 0 }),
      ]),
    },
    {
      id: "todo-hoja-2",
      background: { color: "#DDEBE3", texture: "dots", assetId: null },
      elements: [
        ...(["rect", "ellipse", "triangle", "star", "heart", "leaf", "arrow", "blob"] as const).map((shape, i): FreeElement => ({
          ...box(`s-${shape}`, 30 + (i % 4) * 138, 30 + Math.floor(i / 4) * 130, 118, 100, i * 7), type: "shape", shape, fill: i % 2 ? null : "#1F7A4D", stroke: i % 2 ? "#C4532D" : "#0E3B26", strokeWidth: 3, radius: 18, opacity: i === 2 ? 0.5 : 1,
        })),
        ...(["lined", "grid", "dots", "note", "torn", "tape"] as const).map((paper, i): FreeElement => ({
          ...box(`p-${paper}`, 30 + (i % 3) * 185, 320 + Math.floor(i / 3) * 180, 165, paper === "tape" ? 40 : 150, i * 3 - 8), type: "paper", paper, color: i === 5 ? "#F2C9A1" : "#FFFFFF", lineColor: "#9DB7D6", marginColor: "#D77", gap: 18, shadow: true,
        } as FreeElement)),
        ...(["solid", "dashed", "dotted"] as const).map((dash, i): FreeElement => ({ ...box(`l-${dash}`, 40, 700 + i * 30, 500, 2 + i * 2, i === 1 ? -3 : 0), type: "line", color: "#2B5C8A", dash })),
      ].map((el) => (el.type === "paper" && el.marginColor ? { ...el, marginColor: "#DD7777" as const } : el)),
    },
  ],
};
