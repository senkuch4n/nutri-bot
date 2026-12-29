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
  footerTextLine,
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
  type PatientDataBlock,
  type PlanHeadingBlock,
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
import { FORMAL, bodyLines, formalMeals, patientDataColumns, type FormalItem } from "./formal-layout";
import { MEALS_PT, mealGroups, mealsPalette, mealsTotals, pairs, weekColumns, type MealGroup } from "./meals-layout";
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

/**
 * Interlineado del cuerpo, el mismo que la hoja del editor. Todo texto con `fontSize` propio lo repite: heredado llega ya
 * convertido a pt con el tamaño del padre, y no crece ni se achica con la letra.
 */
export const LINE_HEIGHT = 1.45;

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
  const text = footerTextLine(block, { ...ctx.branding, issuedAt: ctx.input.issuedAt });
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
          lineHeight: LINE_HEIGHT,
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
    <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 11, lineHeight: LINE_HEIGHT }}>{title}</Text>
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

function RecipeRow({ block, item, recipe }: { block: MealsBlock; item: MealItemView; recipe: RecipeItemView }) {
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
const NOTE: Style = { fontSize: 8.5, lineHeight: LINE_HEIGHT, color: pdfColors.muted, marginTop: 1 };

function ItemRows({ block, items }: { block: MealsBlock; items: MealItemView[] }) {
  return (
    <>
      {items.map((item) =>
        item.recipe ? (
          <RecipeRow key={item.id} block={block} item={item} recipe={item.recipe} />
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
      {meal.isOptions ? <Text style={{ fontSize: 8.5, lineHeight: LINE_HEIGHT, color: pdfColors.muted, marginTop: 4, marginBottom: 2 }}>Elegí una:</Text> : null}
      <ItemRows block={block} items={meal.items} />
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
          <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 9.5, lineHeight: LINE_HEIGHT, marginBottom: 2, color: dayColor }}>
            {WEEKDAY_LABELS[day].long}
          </Text>
          <ItemRows block={block} items={items} />
        </View>
      ))}
    </View>
  );
}

function Meals({ ctx, block }: { ctx: DesignRenderContext; block: MealsBlock }) {
  if (block.layout === "formal") return <FormalMealsView ctx={ctx} block={block} />;
  if (block.layout && block.layout !== "list") return <StyledMeals ctx={ctx} block={block} layout={block.layout} />;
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
          <Text style={{ fontSize: 8.5, lineHeight: LINE_HEIGHT, color: pdfColors.muted, marginBottom: 2 }}>{totals.label}</Text>
          <Text style={{ fontSize: 10, lineHeight: LINE_HEIGHT, fontWeight: 500 }}>{formatMacrosLine(totals.macros)}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ─── Comidas: editorial, tarjetas y semana (el lienzo las aproxima en canvas-blocks.tsx) ────

type MealsProps = { ctx: DesignRenderContext; block: MealsBlock };

/** Alimentos sin renglones: nombre y, a la derecha (o debajo si es angosto), cuánto. */
function PlainItems({ block, items, narrow, size }: { block: MealsBlock; items: MealItemView[]; narrow?: boolean; size?: number }) {
  return (
    <>
      {items.map((item) => {
        const quantity = !item.recipe && block.showQuantities ? planItemQuantityText(item) : "";
        const small: Style = { ...NOTE, ...(narrow ? { fontSize: 7, lineHeight: LINE_HEIGHT } : {}), marginTop: 0.5 };
        return (
          <View key={item.id} wrap={false} style={{ flexDirection: narrow ? "column" : "row", justifyContent: "space-between", paddingVertical: narrow ? 2 : 2.5 }}>
            <View style={narrow ? {} : { flex: 1, paddingRight: 8 }}>
              <Text style={size ? { fontSize: size, lineHeight: LINE_HEIGHT } : {}}>{item.recipe ? item.recipe.name : planItemLabel(item)}</Text>
              {item.recipe ? <Text style={small}>{planRecipeDetailText(item.recipe)}</Text> : null}
              {block.showNotes && item.notes ? <Text style={small}>{item.notes}</Text> : null}
            </View>
            {quantity ? (
              <Text style={narrow ? { fontSize: 7, lineHeight: LINE_HEIGHT, color: pdfColors.muted } : { maxWidth: 132, textAlign: "right", color: pdfColors.muted, ...(size ? { fontSize: size, lineHeight: LINE_HEIGHT } : {}) }}>{quantity}</Text>
            ) : null}
          </View>
        );
      })}
    </>
  );
}

function DayName({ ctx, block, children }: MealsProps & { children: string }) {
  return (
    <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 9, lineHeight: LINE_HEIGHT, marginBottom: 2, color: block.dayTitleStyle === "accent" ? mealsPalette(ctx.accent).ink : pdfColors.text }}>
      {children}
    </Text>
  );
}

const fits = (items: readonly MealItemView[]) => items.length <= WHOLE_MEAL_MAX_ROWS;

function EditorialMeal({ ctx, block, group }: MealsProps & { group: MealGroup }) {
  const { line, ink } = mealsPalette(ctx.accent);
  // Una fila por día y el nombre en la primera: así nunca queda solo al pie de la hoja.
  const rows = group.days ?? [{ day: group.meal.id, label: null, items: group.meal.items }];
  return (
    <View>
      {rows.map((row, i) => (
        <View
          key={row.day}
          wrap={!fits(row.items)}
          style={{ flexDirection: "row", ...(i === 0 ? { marginTop: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: line } : { paddingTop: 9 }) }}
        >
          <View style={{ width: MEALS_PT.nameColumn, paddingRight: 12 }}>
            {i === 0 ? (
              <>
                <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 15, lineHeight: 1.2, color: ink }}>{group.meal.name}</Text>
                {group.hints.map((h) => (
                  <Text key={h} style={{ ...NOTE, marginTop: 2 }}>{h}</Text>
                ))}
              </>
            ) : null}
          </View>
          <View style={{ flex: 1, paddingTop: i === 0 && row.label ? 2 : 0 }}>
            {row.label ? <DayName ctx={ctx} block={block}>{row.label}</DayName> : null}
            <PlainItems block={block} items={row.items} />
          </View>
        </View>
      ))}
    </View>
  );
}

function CardsMeal({ ctx, block, group }: MealsProps & { group: MealGroup }) {
  const { tint, ink } = mealsPalette(ctx.accent);
  const card: Style = { backgroundColor: tint, borderRadius: MEALS_PT.cardRadius, padding: MEALS_PT.cardPadding };
  const title = (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
      <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 13, lineHeight: 1.25, color: ink }}>{group.meal.name}</Text>
      {group.hints.length ? <Text style={{ fontSize: 8.5, lineHeight: LINE_HEIGHT, color: pdfColors.muted }}>{group.hints.join(" · ")}</Text> : null}
    </View>
  );
  if (!group.days) {
    return (
      <View style={{ ...card, marginTop: MEALS_PT.cardGap }} wrap={!fits(group.meal.items)}>
        {title}
        <PlainItems block={block} items={group.meal.items} />
      </View>
    );
  }
  const width = (ctx.contentWidth - MEALS_PT.cardGap) / 2;
  return (
    <View style={{ marginTop: 16 }}>
      {pairs(group.days).map((pair, i) => (
        // El nombre de la comida va pegado a sus primeros días: nunca queda solo al pie de la hoja.
        <View key={pair[0]!.day} wrap={!pair.every((d) => fits(d.items))}>
          {i === 0 ? title : null}
          <View style={{ flexDirection: "row", gap: MEALS_PT.cardGap, marginVertical: MEALS_PT.cardGap / 2 }}>
            {pair.map((d) => (
              <View key={d.day} style={{ ...card, width }}>
                <DayName ctx={ctx} block={block}>{d.label}</DayName>
                <PlainItems block={block} items={d.items} size={9} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function WeekMeals({ ctx, block, groups }: MealsProps & { groups: MealGroup[] }) {
  const { tint, line, ink, onAccent } = mealsPalette(ctx.accent);
  const columns = weekColumns(groups);
  const cell: Style = { flex: 1, paddingHorizontal: 4 };
  return (
    <View style={{ marginTop: 14 }}>
      {columns.length ? (
        <View fixed style={{ flexDirection: "row", backgroundColor: ctx.accent, borderRadius: 5, paddingVertical: 4 }}>
          <View style={{ width: MEALS_PT.weekNameColumn }} />
          {columns.map((day) => (
            <Text key={day} style={{ ...cell, ...font(ctx, "heading", "bold"), fontSize: 8, lineHeight: LINE_HEIGHT, color: onAccent }}>{WEEKDAY_LABELS[day].long}</Text>
          ))}
        </View>
      ) : null}
      {groups.map((g, i) => (
        <View
          key={g.meal.id}
          wrap={!(g.days ?? [g.meal]).every((d) => fits(d.items))}
          style={{ flexDirection: "row", paddingVertical: 7, ...(i > 0 || !columns.length ? { borderTopWidth: 0.75, borderTopColor: line } : {}) }}
        >
          <View style={{ width: MEALS_PT.weekNameColumn, paddingLeft: 4, paddingRight: 4 }}>
            <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 8.5, lineHeight: 1.25, color: ink }}>{g.meal.name}</Text>
            {g.hints.map((h) => (
              <Text key={h} style={{ fontSize: 7, lineHeight: LINE_HEIGHT, color: pdfColors.muted, marginTop: 1 }}>{h}</Text>
            ))}
          </View>
          {g.days ? (
            columns.map((day) => (
              <View key={day} style={cell}>
                <PlainItems block={block} items={g.days!.find((d) => d.day === day)?.items ?? []} narrow size={8} />
              </View>
            ))
          ) : (
            <View style={{ flex: 1, backgroundColor: tint, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 3 }}>
              <PlainItems block={block} items={g.meal.items} size={8.5} />
            </View>
          )}
        </View>
      ))}
    </View>
  );
}

function StyledMeals({ ctx, block, layout }: MealsProps & { layout: "editorial" | "cards" | "week" }) {
  const groups = mealGroups(ctx.input.meals);
  const totals = mealsTotals(ctx.input.meals);
  const { line, onAccent } = mealsPalette(ctx.accent);
  const filled = layout === "cards";
  return (
    <View style={{ marginTop: block.marginTopPt }}>
      {layout === "week" ? (
        <WeekMeals ctx={ctx} block={block} groups={groups} />
      ) : (
        groups.map((g) => (layout === "cards" ? <CardsMeal key={g.meal.id} ctx={ctx} block={block} group={g} /> : <EditorialMeal key={g.meal.id} ctx={ctx} block={block} group={g} />))
      )}
      {block.showTotals && totals.macros ? (
        <View
          wrap={false}
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            marginTop: 14,
            ...(filled ? { backgroundColor: ctx.accent, borderRadius: MEALS_PT.cardRadius, padding: MEALS_PT.cardPadding } : { borderTopWidth: 1, borderTopColor: line, paddingTop: 10 }),
          }}
        >
          <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 10, lineHeight: LINE_HEIGHT, color: filled ? onAccent : pdfColors.text }}>{totals.label}</Text>
          <Text style={{ fontSize: 10, lineHeight: LINE_HEIGHT, color: filled ? onAccent : pdfColors.text }}>{formatMacrosLine(totals.macros)}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ─── Textos, notas, firma, imagen ───────────────────────────────────────────────

function SectionTitle({ ctx, style, children }: { ctx: DesignRenderContext; style: Exclude<PlanSectionsBlock["titleStyle"], "rule">; children: string }) {
  const text = (
    <Text
      minPresenceAhead={40}
      style={{ ...font(ctx, "heading", "bold"), fontSize: 9, lineHeight: LINE_HEIGHT, color: style === "accent" ? ctx.accent : pdfColors.text }}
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
  return <Text style={{ marginTop, fontSize: 9, lineHeight: LINE_HEIGHT, color: pdfColors.muted }}>{resolveMissingText(null, "showUnavailable")}</Text>;
}

// ─── Diseño formal ──────────────────────────────────────────────────────────────

const formalText = (ctx: DesignRenderContext): Style => ({ fontSize: ctx.design.theme.baseSizePt, lineHeight: LINE_HEIGHT, color: FORMAL.ink });

/** Título de sección con una línea negra debajo. */
function FormalHead({ ctx, children }: { ctx: DesignRenderContext; children: string }) {
  return (
    <Text
      minPresenceAhead={48}
      style={{
        ...font(ctx, "heading", "bold"),
        fontSize: ctx.design.theme.baseSizePt + FORMAL.headExtra,
        lineHeight: 1.2,
        color: FORMAL.ink,
        paddingBottom: 4,
        borderBottomWidth: 0.75,
        borderBottomColor: FORMAL.ink,
        marginBottom: 7,
      }}
    >
      {children}
    </Text>
  );
}

/** Un renglón más largo que esto (casi media hoja) se puede partir; uno más corto, no. */
const FORMAL_WHOLE_TEXT = 1500;

/** Un texto con su título, que nunca queda solo al pie de la hoja: va pegado al primer renglón. */
function FormalSection({ ctx, title, body, marginTop }: { ctx: DesignRenderContext; title: string; body: string; marginTop: number }) {
  const [first, ...rest] = bodyLines(body);
  return (
    <View style={{ marginTop }}>
      <View wrap={(first?.text.length ?? 0) > FORMAL_WHOLE_TEXT}>
        <FormalHead ctx={ctx}>{title}</FormalHead>
        <FormalLines ctx={ctx} lines={first ? [first] : []} />
      </View>
      <FormalLines ctx={ctx} lines={rest} />
    </View>
  );
}

function FormalLines({ ctx, lines }: { ctx: DesignRenderContext; lines: ReturnType<typeof bodyLines> }) {
  return lines.map((line, i) =>
    line.bullet ? (
      <View key={i} wrap={line.text.length > FORMAL_WHOLE_TEXT} style={{ flexDirection: "row" }}>
        <Text style={{ ...formalText(ctx), width: 12 }}>•</Text>
        <Text style={{ ...formalText(ctx), flex: 1 }}>{line.text}</Text>
      </View>
    ) : (
      <Text key={i} style={formalText(ctx)}>{line.text || " "}</Text>
    ),
  );
}

function PlanHeading({ ctx, block }: { ctx: DesignRenderContext; block: PlanHeadingBlock }) {
  const [name, ...rest] = professionalBlockLines(ctx.branding.professional, { showTitle: true, showLicense: true, layout: "stacked", ifMissing: "hide" });
  const side: Style = { fontSize: FORMAL.sideSize, lineHeight: LINE_HEIGHT, color: FORMAL.soft, textAlign: "right" };
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginTop: block.marginTopPt }}>
      <View style={{ flex: 1, paddingRight: 20 }}>
        <Text style={{ ...font(ctx, "heading", "bold"), fontSize: FORMAL.nameSize, lineHeight: 1.15, letterSpacing: -0.5, color: FORMAL.ink }}>{ctx.input.patientName}</Text>
        <Text style={{ fontSize: FORMAL.planSize, lineHeight: 1.35, marginTop: 3, color: FORMAL.ink }}>{ctx.input.planTitle}</Text>
      </View>
      <View style={{ maxWidth: ctx.contentWidth * 0.42, paddingTop: 4, alignItems: "flex-end" }}>
        {block.showLogo && ctx.branding.logo ? (
          <View style={{ marginBottom: 6 }}>
            <Logo ctx={ctx} block={{ id: block.id, type: "logo", heightPt: FORMAL.logoHeight, align: "right" }} />
          </View>
        ) : null}
        {name ? <Text style={{ ...side, ...font(ctx, "body", "bold"), color: FORMAL.ink }}>{name}</Text> : null}
        {rest.map((line) => (
          <Text key={line} style={side}>{line}</Text>
        ))}
        {block.showDate ? <Text style={side}>{formatIssueDate(ctx.input.issuedAt, "long", ctx.branding.timeZone)}</Text> : null}
      </View>
    </View>
  );
}

function PatientData({ ctx, block }: { ctx: DesignRenderContext; block: PatientDataBlock }) {
  const columns = patientDataColumns(block, ctx.input, ctx.branding.timeZone);
  if (columns.length === 0) return null;
  return (
    <View style={{ marginTop: block.marginTopPt }} wrap={false}>
      <FormalHead ctx={ctx}>{block.title}</FormalHead>
      <View style={{ flexDirection: "row" }}>
        {columns.map((rows, i) => (
          <View key={i} style={{ width: "50%", paddingRight: 10 }}>
            {rows.map((r) => (
              <Text key={r.label} style={formalText(ctx)}>
                <Text style={font(ctx, "body", "bold")}>{`${r.label}: `}</Text>
                {r.value}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function FormalItemRow({ ctx, item, quantityColumn }: { ctx: DesignRenderContext; item: FormalItem; quantityColumn: number }) {
  return (
    <View style={{ flexDirection: "row", paddingVertical: 0.6 }} wrap={false}>
      {quantityColumn ? <Text style={{ ...formalText(ctx), width: quantityColumn, paddingRight: 6 }}>{item.quantity}</Text> : null}
      <View style={{ flex: 1 }}>
        <Text style={formalText(ctx)}>{item.name}</Text>
        {item.details.map((d) => (
          <Text key={d} style={{ fontSize: 9, lineHeight: LINE_HEIGHT, color: FORMAL.soft }}>{d}</Text>
        ))}
      </View>
    </View>
  );
}

/** Más renglones que esto no entran seguro en una hoja: la fila se parte. */
const FORMAL_MAX_ITEMS = 24;

function FormalMealsView({ ctx, block }: MealsProps) {
  const layout = formalMeals(ctx.input.meals, block);
  const totals = block.showTotals ? mealsTotals(ctx.input.meals) : null;
  const strong: Style = { ...formalText(ctx), ...font(ctx, "heading", "bold"), paddingRight: 8 };
  const rows =
    layout.kind === "daily"
      ? layout.meals.map((m) => ({
          id: m.id,
          whole: m.items.length <= FORMAL_MAX_ITEMS,
          view: (
            <View style={{ flexDirection: "row", marginBottom: 9 }}>
              <Text style={{ ...strong, width: FORMAL.mealColumn }}>{m.name}</Text>
              <View style={{ flex: 1 }}>
                {m.isOptions ? <Text style={{ ...formalText(ctx), color: FORMAL.soft }}>Elegí una:</Text> : null}
                {m.items.map((item) => (
                  <FormalItemRow key={item.id} ctx={ctx} item={item} quantityColumn={block.showQuantities ? layout.quantityColumn : 0} />
                ))}
              </View>
            </View>
          ),
        }))
      : layout.days.map((d) => ({
          id: d.id,
          // Con unas 65 letras por renglón: un día que ocupa más de media hoja se parte entre comidas.
          whole: d.meals.reduce((lines, m) => lines + Math.ceil(m.text.length / 65), 0) <= FORMAL_MAX_ITEMS,
          view: (
            <View style={{ flexDirection: "row", marginBottom: 10 }}>
              <Text style={{ ...strong, width: FORMAL.dayColumn }}>{d.label}</Text>
              <View style={{ flex: 1 }}>
                {d.meals.map((m) => (
                  <View key={m.id} wrap={m.text.length > FORMAL_WHOLE_TEXT} style={{ flexDirection: "row", paddingVertical: 0.6 }}>
                    <Text style={{ ...formalText(ctx), width: FORMAL.dayMealColumn, paddingRight: 6, color: FORMAL.soft }}>{m.name}</Text>
                    <Text style={{ ...formalText(ctx), flex: 1 }}>{m.text}</Text>
                  </View>
                ))}
              </View>
            </View>
          ),
        }));
  if (rows.length === 0) return null;
  return (
    <View style={{ marginTop: block.marginTopPt }}>
      {rows.map((r, i) => (
        // El título va pegado a la primera fila: nunca queda solo al pie de la hoja.
        <View key={r.id} wrap={!r.whole}>
          {i === 0 ? <FormalHead ctx={ctx}>Plan de comidas</FormalHead> : null}
          {r.view}
        </View>
      ))}
      {totals?.macros ? (
        <Text style={formalText(ctx)}>
          <Text style={font(ctx, "body", "bold")}>{`${totals.label}: `}</Text>
          {formatMacrosLine(totals.macros)}
        </Text>
      ) : null}
    </View>
  );
}

function PlanSections({ ctx, block }: { ctx: DesignRenderContext; block: PlanSectionsBlock }) {
  const sections = selectPlanSections(ctx.input.sections ?? [], block);
  if (sections.length === 0) return block.ifMissing === "showUnavailable" ? <Unavailable marginTop={block.marginTopPt + 16} /> : null;
  const { titleStyle } = block;
  if (titleStyle === "rule") {
    return (
      <View style={{ marginTop: block.marginTopPt }}>
        {sections.map((s, i) => (
          <FormalSection key={`${i}-${s.title}`} ctx={ctx} title={s.title} body={s.body} marginTop={FORMAL.sectionGap} />
        ))}
      </View>
    );
  }
  return (
    <View style={{ marginTop: block.marginTopPt }}>
      {sections.map((s, i) => (
        <View key={`${i}-${s.title}`}>
          <SectionTitle ctx={ctx} style={titleStyle}>
            {s.title}
          </SectionTitle>
          <Text style={{ fontSize: 9, lineHeight: LINE_HEIGHT, color: pdfColors.muted }}>{s.body}</Text>
        </View>
      ))}
    </View>
  );
}

function PlanNotes({ ctx, block }: { ctx: DesignRenderContext; block: PlanNotesBlock }) {
  const notes = resolveMissingText(ctx.input.planNotes, block.ifMissing);
  if (notes === null) return null;
  if (block.titleStyle === "rule") {
    return <FormalSection ctx={ctx} title={block.title} body={notes} marginTop={block.marginTopPt + FORMAL.sectionGap} />;
  }
  return (
    <View style={{ marginTop: block.marginTopPt }} wrap={false}>
      <Text style={{ ...font(ctx, "heading", "bold"), fontSize: 9, lineHeight: LINE_HEIGHT, marginTop: 16, marginBottom: 2 }}>{block.title}</Text>
      <Text style={{ fontSize: 9, lineHeight: LINE_HEIGHT, color: pdfColors.muted }}>{notes}</Text>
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
    case "planHeading":
      return <PlanHeading ctx={ctx} block={block} />;
    case "patientData":
      return <PatientData ctx={ctx} block={block} />;
    case "patientName":
      return (
        <Text style={{ marginTop: block.marginTopPt, fontSize: block.sizePt, lineHeight: LINE_HEIGHT, color: colorOf(ctx, block.color), textAlign: TEXT_ALIGN[block.align] }}>
          {block.label ? `${block.label} ${ctx.input.patientName}` : ctx.input.patientName}
        </Text>
      );
    case "issueDate": {
      const date = formatIssueDate(ctx.input.issuedAt, block.format, ctx.branding.timeZone);
      return (
        <Text style={{ marginTop: block.marginTopPt, fontSize: block.sizePt, lineHeight: LINE_HEIGHT, color: colorOf(ctx, block.color), textAlign: TEXT_ALIGN[block.align] }}>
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
