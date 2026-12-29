// Lienzo libre: hojas donde cada elemento va donde la profesional lo pone (fichas, recetas, folletos). Convive con el
// diseño de plan (../contract.ts) en la misma tabla: lo distingue `kind: "FREE"` dentro del contenido. Nunca es el
// predeterminado ni imprime un plan. Medidas en pt sobre una hoja A4; `x`/`y` son la esquina superior izquierda antes de
// girar, y el giro es en grados, a favor del reloj, sobre el centro. Vocabulario cerrado, igual que el otro contrato.
import { z } from "zod";
import { ASSET_ID_PATTERN, BLOCK_ID_PATTERN, HEX_COLOR_PATTERN, hasControlChars, type HexColor } from "../contract";

export const FREE_PAGE = { width: 595.28, height: 841.89 } as const;

export const FREE_LIMITS = {
  maxPages: 12,
  maxElementsPerPage: 150,
  textMax: 4000,
  minSize: 4,
  maxSize: 3000,
  fontMin: 5,
  fontMax: 220,
} as const;

export const FREE_FONT_IDS = [
  "inter", "notoSans", "poppins", "montserrat", "nunito", "oswald", "lora", "merriweather", "playfair", "dmSerif", "caveat", "pacifico",
] as const;
export type FreeFontId = (typeof FREE_FONT_IDS)[number];

export const FREE_SHAPES = ["rect", "ellipse", "triangle", "star", "heart", "leaf", "arrow", "blob"] as const;
export type FreeShapeKind = (typeof FREE_SHAPES)[number];
export const FREE_PAPERS = ["lined", "grid", "dots", "note", "torn", "tape"] as const;
export type FreePaperKind = (typeof FREE_PAPERS)[number];
export const FREE_TEXTURES = ["none", "paper", "linen", "dots", "grid"] as const;
export type FreeTexture = (typeof FREE_TEXTURES)[number];

const num = (min: number, max: number) => z.number().finite().min(min).max(max);
const hex = z.custom<HexColor>((v) => typeof v === "string" && HEX_COLOR_PATTERN.test(v), { message: "invalid_hex" });
const id = z.string().regex(BLOCK_ID_PATTERN);
const assetId = z.string().regex(ASSET_ID_PATTERN);

const box = {
  id,
  x: num(-FREE_LIMITS.maxSize, FREE_LIMITS.maxSize),
  y: num(-FREE_LIMITS.maxSize, FREE_LIMITS.maxSize),
  w: num(FREE_LIMITS.minSize, FREE_LIMITS.maxSize),
  h: num(0.25, FREE_LIMITS.maxSize),
  rotation: num(-180, 180),
  opacity: num(0.05, 1),
  /** Los que comparten valor se eligen y se mueven juntos. */
  group: id.optional(),
  locked: z.literal(true).optional(),
};

export const freeTextSchema = z
  .object({
    ...box,
    type: z.literal("text"),
    text: z.string().min(1).max(FREE_LIMITS.textMax).refine((s) => !hasControlChars(s) && !s.includes("\t"), { message: "control_chars" }),
    font: z.enum(FREE_FONT_IDS),
    size: num(FREE_LIMITS.fontMin, FREE_LIMITS.fontMax),
    bold: z.boolean(),
    underline: z.boolean(),
    color: hex,
    align: z.enum(["left", "center", "right", "justify"]),
    lineHeight: num(0.7, 3),
    letterSpacing: num(-5, 30),
    /** Un renglón = un punto o un paso. */
    list: z.enum(["none", "bullet", "number"]),
  })
  .strict();

export const freeImageSchema = z
  .object({ ...box, type: z.literal("image"), assetId, radius: num(0, 400), flip: z.boolean() })
  .strict();

export const freeShapeSchema = z
  .object({ ...box, type: z.literal("shape"), shape: z.enum(FREE_SHAPES), fill: hex.nullable(), stroke: hex.nullable(), strokeWidth: num(0.25, 40), radius: num(0, 400) })
  .strict();

/** `h` es el grosor. */
export const freeLineSchema = z
  .object({ ...box, type: z.literal("line"), color: hex, dash: z.enum(["solid", "dashed", "dotted"]) })
  .strict();

export const freePaperSchema = z
  .object({ ...box, type: z.literal("paper"), paper: z.enum(FREE_PAPERS), color: hex, lineColor: hex, marginColor: hex.nullable(), gap: num(8, 60), shadow: z.boolean() })
  .strict();

export const freeElementSchema = z.discriminatedUnion("type", [freeTextSchema, freeImageSchema, freeShapeSchema, freeLineSchema, freePaperSchema]);

export const freePageSchema = z
  .object({
    id,
    background: z.object({ color: hex, texture: z.enum(FREE_TEXTURES), assetId: assetId.nullable() }).strict(),
    /** Del fondo al frente. */
    elements: z.array(freeElementSchema).max(FREE_LIMITS.maxElementsPerPage),
  })
  .strict();

export const freeDesignSchema = z
  .object({ schemaVersion: z.literal(1), kind: z.literal("FREE"), pages: z.array(freePageSchema).min(1).max(FREE_LIMITS.maxPages) })
  .strict()
  .superRefine(({ pages }, ctx) => {
    const seen = new Set<string>();
    for (const page of pages) {
      for (const { id } of [page, ...page.elements]) {
        if (seen.has(id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "duplicate_id" });
        seen.add(id);
      }
    }
  });

export type FreeText = z.infer<typeof freeTextSchema>;
export type FreeImage = z.infer<typeof freeImageSchema>;
export type FreeShape = z.infer<typeof freeShapeSchema>;
export type FreeLine = z.infer<typeof freeLineSchema>;
export type FreePaper = z.infer<typeof freePaperSchema>;
export type FreeElement = z.infer<typeof freeElementSchema>;
export type FreePage = z.infer<typeof freePageSchema>;
export type FreeBackground = FreePage["background"];
export type FreeDesign = z.infer<typeof freeDesignSchema>;

export function blankFreePage(id: string): FreePage {
  return { id, background: { color: "#FFFFFF", texture: "none", assetId: null }, elements: [] };
}

export function blankFreeDesign(): FreeDesign {
  return { schemaVersion: 1, kind: "FREE", pages: [blankFreePage("pagina-1")] };
}
