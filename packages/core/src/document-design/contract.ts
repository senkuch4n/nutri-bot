// HU-032a (NutriBot Studio): contrato JSON v1 de un diseño de documento (SDD 5.1). Lo validan el
// editor (cliente), las server actions y el dominio; lo interpretan dos renderers (HTML del lienzo y
// react-pdf). Vocabulario cerrado: todo objeto es .strict() y ninguna propiedad acepta URL, HTML ni
// data:. Subpath propio (`@nutri-bot/core/document-design`): el bot no lo carga.
import { z } from "zod";
import { LOGO_IMAGE_MAX_BYTES } from "../professional-identity";

export const DOCUMENT_DESIGN_SCHEMA_VERSION = 1 as const;
export type DocumentKindValue = "PLAN";

export const DOCUMENT_DESIGN_LIMITS = {
  nameMin: 1,
  nameMax: 80,
  maxContentBytes: 128 * 1024,
  maxBodyBlocks: 60,
  maxZoneBlocks: 3,
  textMax: 2000,
  labelMax: 40,
  sectionTitleMax: 80,
  maxSelectedSections: 20,
  maxDesignsPerTenant: 100, // incluye archivados (Q6)
  maxAssetsPerTenant: 30, // D4
  assetMaxBytes: LOGO_IMAGE_MAX_BYTES, // 2 MB, mismo tope que el logo
  assetMaxSidePx: 3000,
} as const;

export const DESIGN_FONT_IDS = ["inter", "lora", "nunito", "merriweather"] as const;
export type DesignFontId = (typeof DESIGN_FONT_IDS)[number];
export const DESIGN_COLOR_TOKENS = ["text", "muted", "accent", "subtle", "white"] as const;
export type DesignColorToken = (typeof DESIGN_COLOR_TOKENS)[number];
export type HexColor = `#${string}`;
/** Token del tema o hex "#RRGGBB". "accent" = color de /ajustes o theme.accent. */
export type DesignColor = DesignColorToken | HexColor;
export type DesignAlign = "left" | "center" | "right";
export type DesignWeight = "regular" | "medium" | "bold";
export type IfMissing = "hide" | "showUnavailable";
export type DesignZone = "header" | "body" | "footer";

// ─── Piezas ─────────────────────────────────────────────────────────────────────

export const BLOCK_ID_PATTERN = /^[A-Za-z0-9_-]{8,40}$/;
export const ASSET_ID_PATTERN = /^[a-z0-9]{20,40}$/;
export const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
// Caracteres de control salvo \t (09) y \n (0A).
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F]/;

export function hasControlChars(s: string): boolean {
  return CONTROL_CHARS.test(s);
}

const hexColor = z.custom<HexColor>((v) => typeof v === "string" && HEX_COLOR_PATTERN.test(v), {
  message: "invalid_hex",
});
const color = z.union([z.enum(DESIGN_COLOR_TOKENS), hexColor]);
const align = z.enum(["left", "center", "right"]);
const weight = z.enum(["regular", "medium", "bold"]);
const ifMissing = z.enum(["hide", "showUnavailable"]);
const blockId = z.string().regex(BLOCK_ID_PATTERN);
const num = (min: number, max: number) => z.number().finite().min(min).max(max);
const int = (min: number, max: number) => z.number().int().min(min).max(max);
const marginTop = num(0, 48);
const plainText = (min: number, max: number) =>
  z.string().min(min).max(max).refine((s) => !hasControlChars(s), { message: "control_chars" });
/** Labels y títulos: se recortan los espacios al borde. */
const trimmedText = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine((s) => !hasControlChars(s), { message: "control_chars" });

// ─── Bloques ────────────────────────────────────────────────────────────────────

export const logoBlockSchema = z
  .object({ id: blockId, type: z.literal("logo"), heightPt: num(16, 96), align })
  .strict();

export const professionalBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("professional"),
    showTitle: z.boolean(),
    showLicense: z.boolean(),
    layout: z.enum(["inline", "stacked"]),
    sizePt: num(7, 24),
    weight,
    color,
    align,
    ifMissing,
  })
  .strict();

export const footerTextBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("footerText"),
    sizePt: num(6, 12),
    color,
    align,
    /** Qué va si no hay texto en Ajustes. Sin el campo (diseños anteriores) = la fecha. */
    whenEmpty: z.enum(["date", "professional"]).optional(),
  })
  .strict();

export const pageNumberBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("pageNumber"),
    format: z.enum(["short", "long", "of"]),
    sizePt: num(6, 12),
    color,
    align,
  })
  .strict();

export const textBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("text"),
    text: plainText(1, DOCUMENT_DESIGN_LIMITS.textMax),
    sizePt: num(6, 36),
    weight,
    color,
    align,
    background: color.nullable(),
    borderWidthPt: num(0, 4),
    borderColor: color,
    paddingPt: num(0, 24),
    marginTopPt: marginTop,
  })
  .strict();

export const planTitleBlockSchema = z
  .object({ id: blockId, type: z.literal("planTitle"), sizePt: num(10, 36), weight, color, align, marginTopPt: marginTop })
  .strict();

/** Encabezado formal: paciente y plan a la izquierda; logo, profesional y fecha a la derecha. */
export const planHeadingBlockSchema = z
  .object({ id: blockId, type: z.literal("planHeading"), showLogo: z.boolean(), showDate: z.boolean(), marginTopPt: marginTop })
  .strict();

/** Edad, peso, altura, próximo control y macros por día. Lo que no está cargado no aparece. */
export const patientDataBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("patientData"),
    title: trimmedText(1, DOCUMENT_DESIGN_LIMITS.labelMax),
    showPatient: z.boolean(),
    showMacros: z.boolean(),
    marginTopPt: marginTop,
  })
  .strict();

export const patientNameBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("patientName"),
    label: trimmedText(0, DOCUMENT_DESIGN_LIMITS.labelMax),
    sizePt: num(7, 24),
    color,
    align,
    marginTopPt: marginTop,
  })
  .strict();

export const issueDateBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("issueDate"),
    label: trimmedText(0, DOCUMENT_DESIGN_LIMITS.labelMax),
    format: z.enum(["short", "long"]),
    sizePt: num(7, 24),
    color,
    align,
    marginTopPt: marginTop,
  })
  .strict();

/** Cómo se ven las comidas. Sin el campo (diseños anteriores) = "list". `mealTitleStyle` solo corre en "list". */
export const MEALS_LAYOUTS = ["list", "editorial", "cards", "week", "formal"] as const;
export type MealsLayout = (typeof MEALS_LAYOUTS)[number];

export const mealsBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("meals"),
    showNotes: z.boolean(),
    showQuantities: z.boolean(),
    showTotals: z.boolean(),
    mealTitleStyle: z.enum(["bar", "underline", "plain"]),
    dayTitleStyle: z.enum(["plain", "accent"]),
    layout: z.enum(MEALS_LAYOUTS).optional(),
    marginTopPt: marginTop,
  })
  .strict();

export const planSectionsBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("planSections"),
    mode: z.enum(["all", "selected"]),
    titles: z
      .array(trimmedText(1, DOCUMENT_DESIGN_LIMITS.sectionTitleMax))
      .max(DOCUMENT_DESIGN_LIMITS.maxSelectedSections),
    titleStyle: z.enum(["bar", "plain", "accent", "rule"]),
    ifMissing,
    marginTopPt: marginTop,
  })
  .strict();

export const planNotesBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("planNotes"),
    title: trimmedText(1, DOCUMENT_DESIGN_LIMITS.labelMax),
    /** Sin el campo (diseños anteriores) = "plain". */
    titleStyle: z.enum(["plain", "rule"]).optional(),
    ifMissing,
    marginTopPt: marginTop,
  })
  .strict();

export const signatureBlockSchema = z
  .object({ id: blockId, type: z.literal("signature"), align, showLicense: z.boolean(), ifMissing })
  .strict();

export const imageBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("image"),
    assetId: z.string().regex(ASSET_ID_PATTERN),
    widthPct: int(10, 100),
    align,
    marginTopPt: marginTop,
  })
  .strict();

export const dividerBlockSchema = z
  .object({
    id: blockId,
    type: z.literal("divider"),
    thicknessPt: num(0.5, 4),
    color,
    marginVerticalPt: num(0, 48),
  })
  .strict();

export const spacerBlockSchema = z
  .object({ id: blockId, type: z.literal("spacer"), heightPt: num(4, 120) })
  .strict();

export const zoneBlockSchema = z.discriminatedUnion("type", [
  logoBlockSchema,
  professionalBlockSchema,
  footerTextBlockSchema,
  pageNumberBlockSchema,
  textBlockSchema,
]);

export const bodyBlockSchema = z.discriminatedUnion("type", [
  logoBlockSchema,
  professionalBlockSchema,
  textBlockSchema,
  planTitleBlockSchema,
  planHeadingBlockSchema,
  patientDataBlockSchema,
  patientNameBlockSchema,
  issueDateBlockSchema,
  mealsBlockSchema,
  planSectionsBlockSchema,
  planNotesBlockSchema,
  signatureBlockSchema,
  imageBlockSchema,
  dividerBlockSchema,
  spacerBlockSchema,
]);

// ─── Documento ──────────────────────────────────────────────────────────────────

const margin = int(18, 96);

export const documentDesignV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    kind: z.literal("PLAN"),
    page: z
      .object({
        size: z.literal("A4"),
        orientation: z.literal("portrait"),
        marginsPt: z.object({ top: margin, right: margin, bottom: margin, left: margin }).strict(),
      })
      .strict(),
    theme: z
      .object({
        accent: z.union([z.literal("settings"), hexColor]),
        fonts: z.object({ body: z.enum(DESIGN_FONT_IDS), heading: z.enum(DESIGN_FONT_IDS) }).strict(),
        baseSizePt: num(8, 12),
      })
      .strict(),
    header: z
      .object({
        repeat: z.enum(["everyPage", "firstPage"]),
        background: z.union([z.literal("none"), color]),
        accentRule: z.boolean(),
        blocks: z.array(zoneBlockSchema).max(DOCUMENT_DESIGN_LIMITS.maxZoneBlocks),
      })
      .strict(),
    body: z.object({ blocks: z.array(bodyBlockSchema).max(DOCUMENT_DESIGN_LIMITS.maxBodyBlocks) }).strict(),
    footer: z
      .object({
        topRule: z.boolean(),
        blocks: z.array(zoneBlockSchema).max(DOCUMENT_DESIGN_LIMITS.maxZoneBlocks),
      })
      .strict(),
  })
  .strict()
  .superRefine((doc, ctx) => {
    // Ids de bloque únicos en todo el documento.
    const seen = new Set<string>();
    for (const b of [...doc.header.blocks, ...doc.body.blocks, ...doc.footer.blocks]) {
      if (seen.has(b.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "duplicate_block_id" });
      seen.add(b.id);
    }
  });

// ─── Tipos (inferidos) ──────────────────────────────────────────────────────────

export type LogoBlock = z.infer<typeof logoBlockSchema>;
export type ProfessionalBlock = z.infer<typeof professionalBlockSchema>;
export type FooterTextBlock = z.infer<typeof footerTextBlockSchema>;
export type PageNumberBlock = z.infer<typeof pageNumberBlockSchema>;
export type TextBlock = z.infer<typeof textBlockSchema>;
export type PlanTitleBlock = z.infer<typeof planTitleBlockSchema>;
export type PlanHeadingBlock = z.infer<typeof planHeadingBlockSchema>;
export type PatientDataBlock = z.infer<typeof patientDataBlockSchema>;
export type PatientNameBlock = z.infer<typeof patientNameBlockSchema>;
export type IssueDateBlock = z.infer<typeof issueDateBlockSchema>;
export type MealsBlock = z.infer<typeof mealsBlockSchema>;
export type PlanSectionsBlock = z.infer<typeof planSectionsBlockSchema>;
export type PlanNotesBlock = z.infer<typeof planNotesBlockSchema>;
export type SignatureBlock = z.infer<typeof signatureBlockSchema>;
export type ImageBlock = z.infer<typeof imageBlockSchema>;
export type DividerBlock = z.infer<typeof dividerBlockSchema>;
export type SpacerBlock = z.infer<typeof spacerBlockSchema>;

export type ZoneBlock = z.infer<typeof zoneBlockSchema>;
export type BodyBlock = z.infer<typeof bodyBlockSchema>;
export type DesignBlock = ZoneBlock | BodyBlock;
export type DesignBlockType = DesignBlock["type"];

export type DocumentDesignV1 = z.infer<typeof documentDesignV1Schema>;
/** Alias de la versión vigente: lo que usan el editor, el dominio y los renderers. */
export type DocumentDesignContent = DocumentDesignV1;

/** Bytes UTF-8 del JSON (el tope de DOCUMENT_DESIGN_LIMITS.maxContentBytes). null si no serializa. */
export function designContentBytes(raw: unknown): number | null {
  try {
    const json = JSON.stringify(raw);
    if (json === undefined) return null;
    return new TextEncoder().encode(json).length;
  } catch {
    return null;
  }
}
