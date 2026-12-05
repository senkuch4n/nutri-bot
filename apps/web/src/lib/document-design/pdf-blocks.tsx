// HU-032a (SDD 7.3): un componente react-pdf por tipo de bloque del contrato v1. Mismas reglas que
// tiene que aproximar el lienzo HTML (032a-2). Ningún bloque lee datos que no estén en input /
// branding / assets; nada de red. Sin "server-only": lo usan los tests.
import type { ReactNode } from "react";
import { Image, Text, View, type Styles } from "@react-pdf/renderer";
import {
  WEEKDAYS,
  WEEKDAY_LABELS,
  computeWeeklyTotals,
  detectSignatureImageMime,
  formatMacrosLine,
  itemsForDay,
  professionalSignatureLines,
} from "@nutri-bot/core";
import {
  formatIssueDate,
  pageNumberText,
  professionalBlockLines,
  readImageDimensions,
  resolveDesignColor,
  resolveMissingText,
  selectPlanSections,
  type BodyBlock,
  type DesignAlign,
  type DesignColor,
  type DesignWeight,
  type DocumentDesignV1,
  type FooterTextBlock,
  type ImageBlock,
  type LogoBlock,
  type MealsBlock,
  type PageNumberBlock,
  type PlanNotesBlock,
  type PlanSectionsBlock,
  type ProfessionalBlock,
  type SignatureBlock,
  type TextBlock,
  type ZoneBlock,
} from "@nutri-bot/core/document-design";
import type { MealItemView, MealView } from "@/components/meals-editor";
import type { RecipeItemView } from "@/components/recipe-picker/types";
import { DEFAULT_PDF_ACCENT, pdfColors } from "@/lib/pdf-theme";
import { planItemLabel, planItemQuantityText, planRecipeDetailText } from "@/lib/plan-pdf-text";
import { designFontFamily, designFontWeight } from "./pdf-fonts";
import type { DesignAssets, DesignBranding, DesignedPlanPdfInput } from "./types";

/** Lo que necesita cada bloque para dibujarse. */
export type DesignRenderContext = {
  design: DocumentDesignV1;
  input: DesignedPlanPdfInput;
  branding: DesignBranding;
  assets: DesignAssets;
  accent: string;
  /** Ancho útil de la hoja en pt (A4 menos márgenes). */
  contentWidth: number;
};

type Style = Styles[string];

export const A4_WIDTH_PT = 595.28;
/** Comida "Igual todos los días" con más ítems que esto se parte entre filas (no entra en una hoja). */
const WHOLE_MEAL_MAX_ROWS = 15;

export function accentFor(design: DocumentDesignV1, branding: DesignBranding): string {
  return design.theme.accent === "settings" ? branding.accentColor || DEFAULT_PDF_ACCENT : design.theme.accent;
}

export function colorOf(ctx: DesignRenderContext, c: DesignColor): string {
  return resolveDesignColor(c, ctx.accent, pdfColors);
}

function font(ctx: DesignRenderContext, which: "body" | "heading", weight: DesignWeight): Style {
  const id = ctx.design.theme.fonts[which];
  return { fontFamily: designFontFamily(id), fontWeight: designFontWeight(id, weight) };
}

const TEXT_ALIGN: Record<DesignAlign, "left" | "center" | "right"> = { left: "left", center: "center", right: "right" };
const FLEX_ALIGN: Record<DesignAlign, "flex-start" | "center" | "flex-end"> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
};

/** `{ data, format }` para react-pdf (nunca data URL); null si no es PNG/JPEG por magic bytes. */
function pdfImageSource(img: { data: Buffer; mimeType: string }): { data: Buffer; format: "png" | "jpg" } | null {
  const mime = detectSignatureImageMime(img.data);
  if (mime !== img.mimeType) return null;
  return { data: img.data, format: mime === "image/png" ? "png" : "jpg" };
}

// ─── Bloques de zona y de cuerpo ────────────────────────────────────────────────

function Logo({ ctx, block }: { ctx: DesignRenderContext; block: LogoBlock }) {
  const logo = ctx.branding.logo;
  const src = logo ? pdfImageSource(logo) : null;
  if (!logo || !src) return null;
  const dims = readImageDimensions(logo.data, logo.mimeType === "image/png" ? "image/png" : "image/jpeg");
  const ratio = dims ? dims.width / dims.height : 1;
  const width = Math.min(block.heightPt * ratio, ctx.contentWidth);
  return (
    <View style={{ alignItems: FLEX_ALIGN[block.align] }}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf/renderer Image, not an <img> */}
      <Image src={src} style={{ width, height: width / ratio, objectFit: "contain" }} />
    </View>
  );
}

function Professional({ ctx, block }: { ctx: DesignRenderContext; block: ProfessionalBlock }) {
  const lines = professionalBlockLines(ctx.branding.professional, block);
  if (lines.length === 0) return null;
  return (
    <View>
      {lines.map((line, i) => (
        <Text
          key={i}
          style={{
            ...font(ctx, "body", i === 0 ? block.weight : "regular"),
            fontSize: i === 0 ? block.sizePt : Math.max(block.sizePt - 1.5, 6),
            color: i === 0 ? colorOf(ctx, block.color) : pdfColors.muted,
            textAlign: TEXT_ALIGN[block.align],
            lineHeight: 1.3,
          }}
        >
          {line}
        </Text>
      ))}
    </View>
  );
}

function FooterTextView({ ctx, block }: { ctx: DesignRenderContext; block: FooterTextBlock }) {
  const text =
    ctx.branding.footerText?.trim() ||
    `Generado el ${formatIssueDate(ctx.input.issuedAt, "short", ctx.branding.timeZone)}`;
  return (
    // P9: el pie trunca a 2 líneas (maxLines es una propiedad de estilo en react-pdf 4.9).
    <Text style={{ maxLines: 2, textOverflow: "ellipsis", fontSize: block.sizePt, color: colorOf(ctx, block.color), textAlign: TEXT_ALIGN[block.align] }}>
      {text}
    </Text>
  );
}

function PageNumberView({ ctx, block }: { ctx: DesignRenderContext; block: PageNumberBlock }) {
  return (
    <Text
      style={{ fontSize: block.sizePt, color: colorOf(ctx, block.color), textAlign: TEXT_ALIGN[block.align] }}
      render={({ pageNumber, totalPages }) => pageNumberText(pageNumber, totalPages ?? pageNumber, block.format)}
    />
  );
}

function TextView({ ctx, block }: { ctx: DesignRenderContext; block: TextBlock }) {
  return (
    <View
      style={{
        marginTop: block.marginTopPt,
        padding: block.paddingPt,
        ...(block.background ? { backgroundColor: colorOf(ctx, block.background) } : {}),
        ...(block.borderWidthPt > 0 ? { borderWidth: block.borderWidthPt, borderColor: colorOf(ctx, block.borderColor) } : {}),
      }}
    >
      <Text
        style={{
          ...font(ctx, "body", block.weight),
          fontSize: block.sizePt,
          color: colorOf(ctx, block.color),
          textAlign: TEXT_ALIGN[block.align],
        }}
      >
        {block.text}
      </Text>
    </View>
  );
}

/** Bloque de zona (cabecera/pie). */
export function ZoneBlockView({ ctx, block }: { ctx: DesignRenderContext; block: ZoneBlock }) {
  switch (block.type) {
    case "logo":
      return <Logo ctx={ctx} block={block} />;
    case "professional":
      return <Professional ctx={ctx} block={block} />;
    case "footerText":
      return <FooterTextView ctx={ctx} block={block} />;
    case "pageNumber":
      return <PageNumberView ctx={ctx} block={block} />;
    case "text":
      return <TextView ctx={ctx} block={{ ...block, marginTopPt: 0 }} />;
  }
}

// ─── Comidas (misma lógica que el legacy, plan-pdf.tsx) ─────────────────────────

function MealTitle({ ctx, block, title }: { ctx: DesignRenderContext; block: MealsBlock; title: string }) {
  const text = (
    <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 11 }}>{title}</Text>
  );
  if (block.mealTitleStyle === "bar") {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <View style={{ width: 3, height: 12, backgroundColor: ctx.accent, borderRadius: 1 }} />
        {text}
      </View>
    );
  }
  if (block.mealTitleStyle === "underline") {
    return (
      <View style={{ borderBottomWidth: 1, borderBottomColor: ctx.accent, paddingBottom: 2, marginBottom: 4 }}>{text}</View>
    );
  }
  return <View style={{ marginBottom: 4 }}>{text}</View>;
}

function RecipeRow({ ctx, block, item, recipe }: { ctx: DesignRenderContext; block: MealsBlock; item: MealItemView; recipe: RecipeItemView }) {
  return (
    <View style={ROW} wrap={false}>
      <View style={{ flex: 1, paddingRight: 8 }}>
        <Text>{recipe.name}</Text>
        <Text style={NOTE}>{planRecipeDetailText(recipe)}</Text>
        {block.showNotes && item.notes ? <Text style={NOTE}>{item.notes}</Text> : null}
      </View>
    </View>
  );
}

const ROW: Style = {
  flexDirection: "row",
  justifyContent: "space-between",
  alignItems: "flex-start",
  paddingVertical: 4,
  borderBottomWidth: 0.5,
  borderBottomColor: pdfColors.border,
};
const NOTE: Style = { fontSize: 8.5, color: pdfColors.muted, marginTop: 1 };

function ItemRows({ ctx, block, items }: { ctx: DesignRenderContext; block: MealsBlock; items: MealItemView[] }) {
  return (
    <>
      {items.map((item) =>
        item.recipe ? (
          <RecipeRow key={item.id} ctx={ctx} block={block} item={item} recipe={item.recipe} />
        ) : (
          <View key={item.id} style={ROW} wrap={false}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text>{planItemLabel(item)}</Text>
              {block.showNotes && item.notes ? <Text style={NOTE}>{item.notes}</Text> : null}
            </View>
            {block.showQuantities ? (
              <Text style={{ width: item.measure ? 132 : 64, textAlign: "right", color: pdfColors.muted }}>
                {planItemQuantityText(item)}
              </Text>
            ) : null}
          </View>
        ),
      )}
    </>
  );
}

/** Comida "Igual todos los días" (o de un plan no semanal). Hasta 15 ítems no se parte (como el legacy). */
function WholeMeal({ ctx, block, meal, title }: { ctx: DesignRenderContext; block: MealsBlock; meal: MealView; title: string }) {
  const keepTogether = meal.items.length <= WHOLE_MEAL_MAX_ROWS;
  return (
    <View style={{ marginTop: 18 }} wrap={!keepTogether}>
      {/* P5: el título se repite si la comida cruza de página (solo puede pasar si se parte). */}
      <View fixed={!keepTogether}>
        <MealTitle ctx={ctx} block={block} title={title} />
      </View>
      {meal.isOptions ? <Text style={{ fontSize: 8.5, color: pdfColors.muted, marginTop: 4, marginBottom: 2 }}>Elegí una:</Text> : null}
      <ItemRows ctx={ctx} block={block} items={meal.items} />
    </View>
  );
}

/** Comida "Cambia cada día": el bloque que no se parte es el día; días sin ítems se omiten. */
function PerDayMeal({ ctx, block, meal }: { ctx: DesignRenderContext; block: MealsBlock; meal: MealView }) {
  const days = WEEKDAYS.map((day) => ({ day, items: itemsForDay(meal, day) })).filter((d) => d.items.length > 0);
  if (days.length === 0) return null;
  const dayColor = block.dayTitleStyle === "accent" ? ctx.accent : pdfColors.text;
  return (
    <View style={{ marginTop: 18 }}>
      <View fixed>
        <MealTitle ctx={ctx} block={block} title={meal.name} />
      </View>
      {days.map(({ day, items }) => (
        <View key={day} style={{ marginTop: 8 }} wrap={false}>
          <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 9.5, marginBottom: 2, color: dayColor }}>
            {WEEKDAY_LABELS[day].long}
          </Text>
          <ItemRows ctx={ctx} block={block} items={items} />
        </View>
      ))}
    </View>
  );
}

function Meals({ ctx, block }: { ctx: DesignRenderContext; block: MealsBlock }) {
  const meals = ctx.input.meals;
  const weekly = computeWeeklyTotals(meals);
  const totals = weekly.isWeekly
    ? { label: "Promedio diario", macros: weekly.weeklyAverage }
    : { label: "Total del plan", macros: weekly.days.MON.macros };
  return (
    <View style={{ marginTop: block.marginTopPt }}>
      {weekly.isWeekly ? (
        <>
          {meals.filter((m) => m.mode === "EVERY_DAY").map((m) => (
            <WholeMeal key={m.id} ctx={ctx} block={block} meal={m} title={`${m.name} · Todos los días`} />
          ))}
          {meals.filter((m) => m.mode === "PER_DAY").map((m) => (
            <PerDayMeal key={m.id} ctx={ctx} block={block} meal={m} />
          ))}
        </>
      ) : (
        meals.map((m) => <WholeMeal key={m.id} ctx={ctx} block={block} meal={m} title={m.name} />)
      )}
      {block.showTotals && totals.macros ? (
        <View
          wrap={false}
          style={{
            marginTop: 22,
            padding: 10,
            paddingLeft: 12,
            backgroundColor: pdfColors.subtle,
            borderWidth: 0.5,
            borderColor: pdfColors.border,
            borderLeftWidth: 3,
            borderLeftColor: ctx.accent,
            borderRadius: 6,
          }}
        >
          <Text style={{ fontSize: 8.5, color: pdfColors.muted, marginBottom: 2 }}>{totals.label}</Text>
          <Text style={{ fontSize: 10, fontWeight: 500 }}>{formatMacrosLine(totals.macros)}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ─── Textos, notas, firma, imagen ───────────────────────────────────────────────

function SectionTitle({ ctx, style, children }: { ctx: DesignRenderContext; style: PlanSectionsBlock["titleStyle"]; children: string }) {
  const text = (
    <Text
      minPresenceAhead={40}
      style={{ ...font(ctx, "heading", "bold"), fontSize: 9, color: style === "accent" ? ctx.accent : pdfColors.text }}
    >
      {children}
    </Text>
  );
  if (style !== "bar") return <View style={{ marginTop: 16, marginBottom: 2 }}>{text}</View>;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 16, marginBottom: 2 }} minPresenceAhead={40}>
      <View style={{ width: 3, height: 10, backgroundColor: ctx.accent, borderRadius: 1 }} />
      {text}
    </View>
  );
}

function Unavailable({ marginTop }: { marginTop: number }) {
  return <Text style={{ marginTop, fontSize: 9, color: pdfColors.muted }}>{resolveMissingText(null, "showUnavailable")}</Text>;
}

function PlanSections({ ctx, block }: { ctx: DesignRenderContext; block: PlanSectionsBlock }) {
  const sections = selectPlanSections(ctx.input.sections ?? [], block);
  if (sections.length === 0) return block.ifMissing === "showUnavailable" ? <Unavailable marginTop={block.marginTopPt + 16} /> : null;
  return (
    <View style={{ marginTop: block.marginTopPt }}>
      {sections.map((s, i) => (
        <View key={`${i}-${s.title}`}>
          <SectionTitle ctx={ctx} style={block.titleStyle}>
            {s.title}
          </SectionTitle>
          <Text style={{ fontSize: 9, color: pdfColors.muted }}>{s.body}</Text>
        </View>
      ))}
    </View>
  );
}

function PlanNotes({ ctx, block }: { ctx: DesignRenderContext; block: PlanNotesBlock }) {
  const notes = resolveMissingText(ctx.input.planNotes, block.ifMissing);
  if (notes === null) return null;
  return (
    <View style={{ marginTop: block.marginTopPt }} wrap={false}>
      <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 9, marginTop: 16, marginBottom: 2 }}>{block.title}</Text>
      <Text style={{ fontSize: 9, color: pdfColors.muted }}>{notes}</Text>
    </View>
  );
}

/** Mismas medidas que PdfSignatureBlock (pdf-common.tsx): imagen máx. 180 × 45 pt, línea y aclaración. */
function Signature({ ctx, block }: { ctx: DesignRenderContext; block: SignatureBlock }) {
  const img = ctx.branding.signature;
  const src = img ? pdfImageSource(img) : null;
  if (!src && block.ifMissing === "hide") return null;
  const lines = professionalSignatureLines(ctx.branding.professional);
  return (
    <View style={{ marginTop: 32, alignSelf: FLEX_ALIGN[block.align], width: 180, alignItems: "center" }} wrap={false}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf/renderer Image, not an <img> */}
      {src ? <Image src={src} style={{ width: 180, height: 45, objectFit: "contain", marginBottom: 2 }} /> : null}
      <View style={{ alignSelf: "stretch", borderTopWidth: 0.75, borderTopColor: pdfColors.text, marginBottom: 4 }} />
      <Text style={{ fontSize: 10, fontWeight: 500, textAlign: "center", lineHeight: 1.3 }}>{lines.nameLine}</Text>
      {block.showLicense && lines.licenseLine ? (
        <Text style={{ fontSize: 9, textAlign: "center", lineHeight: 1.3 }}>{lines.licenseLine}</Text>
      ) : null}
    </View>
  );
}

function ImageView({ ctx, block }: { ctx: DesignRenderContext; block: ImageBlock }) {
  // El render ya verificó (render-plan-design.tsx) que el asset existe y sus bytes coinciden.
  const asset = ctx.assets.get(block.assetId);
  const src = asset ? pdfImageSource(asset) : null;
  if (!asset || !src) return null;
  const width = (ctx.contentWidth * block.widthPct) / 100;
  const height = (width * asset.height) / asset.width;
  return (
    <View style={{ marginTop: block.marginTopPt, alignItems: FLEX_ALIGN[block.align] }} wrap={false}>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- @react-pdf/renderer Image, not an <img> */}
      <Image src={src} style={{ width, height }} />
    </View>
  );
}

/** Bloque del cuerpo, en el orden del diseño. */
export function BodyBlockView({ ctx, block }: { ctx: DesignRenderContext; block: BodyBlock }): ReactNode {
  switch (block.type) {
    case "logo":
      return <Logo ctx={ctx} block={block} />;
    case "professional":
      return <Professional ctx={ctx} block={block} />;
    case "text":
      return <TextView ctx={ctx} block={block} />;
    case "planTitle":
      return (
        <Text
          style={{
            ...font(ctx, "heading", block.weight),
            marginTop: block.marginTopPt,
            fontSize: block.sizePt,
            lineHeight: 1.2,
            color: colorOf(ctx, block.color),
            textAlign: TEXT_ALIGN[block.align],
          }}
        >
          {ctx.input.planTitle}
        </Text>
      );
    case "patientName":
      return (
        <Text style={{ marginTop: block.marginTopPt, fontSize: block.sizePt, color: colorOf(ctx, block.color), textAlign: TEXT_ALIGN[block.align] }}>
          {block.label ? `${block.label} ${ctx.input.patientName}` : ctx.input.patientName}
        </Text>
      );
    case "issueDate": {
      const date = formatIssueDate(ctx.input.issuedAt, block.format, ctx.branding.timeZone);
      return (
        <Text style={{ marginTop: block.marginTopPt, fontSize: block.sizePt, color: colorOf(ctx, block.color), textAlign: TEXT_ALIGN[block.align] }}>
          {block.label ? `${block.label} ${date}` : date}
        </Text>
      );
    }
    case "meals":
      return <Meals ctx={ctx} block={block} />;
    case "planSections":
      return <PlanSections ctx={ctx} block={block} />;
    case "planNotes":
      return <PlanNotes ctx={ctx} block={block} />;
    case "signature":
      return <Signature ctx={ctx} block={block} />;
    case "image":
      return <ImageView ctx={ctx} block={block} />;
    case "divider":
      return (
        <View
          style={{ height: block.thicknessPt, backgroundColor: colorOf(ctx, block.color), marginVertical: block.marginVerticalPt }}
        />
      );
    case "spacer":
      return <View style={{ height: block.heightPt }} />;
  }
}
