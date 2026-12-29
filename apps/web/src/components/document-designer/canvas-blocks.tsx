// HU-032a-2 (SDD 8.3, ADR-032-001): render HTML de cada bloque del contrato v1, con la paciente ficticia
// (SAMPLE_PLAN_INPUT) y la marca del consultorio. APROXIMA el PDF (mismas reglas de pdf-blocks.tsx y
// render-plan-design.tsx, en px = pt × escala); la verdad es la vista previa (PDF real).
// SIN hooks y sin "use client": lo usan el lienzo del editor (cliente) y la miniatura de la galería (RSC).
// Nunca recibe bytes: la firma se dibuja como marcador, el logo y las imágenes salen de rutas del panel.
import "./designer-fonts.css";
import type { CSSProperties, ReactNode } from "react";
import { WEEKDAYS, WEEKDAY_LABELS, computeWeeklyTotals, formatMacrosLine, itemsForDay, professionalSignatureLines } from "@nutri-bot/core";
import {
  footerTextLine,
  formatIssueDate,
  pageNumberText,
  professionalBlockLines,
  resolveDesignColor,
  resolveMissingText,
  selectPlanSections,
  type BodyBlock,
  type DesignAlign,
  type DesignBlock,
  type DesignColor,
  type DesignFontId,
  type DesignWeight,
  type DocumentDesignV1,
  type MealsBlock,
  type ZoneBlock,
} from "@nutri-bot/core/document-design";
import type { MealItemView, MealView } from "@/components/meals-editor";
import { FORMAL, bodyLines, formalMeals, patientDataColumns } from "@/lib/document-design/formal-layout";
import { MEALS_PT, mealGroups, mealsPalette, mealsTotals, pairs, weekColumns, type MealGroup } from "@/lib/document-design/meals-layout";
import { DEFAULT_PDF_ACCENT, pdfColors } from "@/lib/pdf-theme";
import { planItemLabel, planItemQuantityText, planRecipeDetailText } from "@/lib/plan-pdf-text";
import type { SamplePlanInput } from "@/lib/document-design/sample-plan";

/** A4 en pt (= px al 100 %). */
export const A4_PT = { width: 595.28, height: 841.89 } as const;
/** Lugar que reserva el PDF abajo para el pie absoluto (render-plan-design.tsx). */
const FOOTER_RESERVE_PT = 36;

/** Marca del consultorio para el lienzo: solo textos y banderas (sin bytes de firma ni logo). */
export type CanvasBranding = {
  professional: { title: string | null; name: string; licenseNumber: string | null };
  accentColor: string | null;
  footerText: string | null;
  hasLogo: boolean;
  hasSignature: boolean;
  timeZone: string;
};

export type CanvasAsset = { id: string; width: number; height: number };

export type CanvasContext = {
  design: DocumentDesignV1;
  input: SamplePlanInput;
  issuedAt: Date;
  branding: CanvasBranding;
  assets: ReadonlyMap<string, CanvasAsset>;
  accent: string;
  /** px por pt. */
  scale: number;
  contentWidthPt: number;
  /** Solo en el editor: el campo que reemplaza al texto del bloque que se está escribiendo. */
  editing?: { id: string; field: ReactNode };
};

export function canvasContext(args: {
  design: DocumentDesignV1;
  input: SamplePlanInput;
  issuedAt: Date;
  branding: CanvasBranding;
  assets: ReadonlyMap<string, CanvasAsset>;
  scale: number;
}): CanvasContext {
  const m = args.design.page.marginsPt;
  return {
    ...args,
    accent: args.design.theme.accent === "settings" ? args.branding.accentColor || DEFAULT_PDF_ACCENT : args.design.theme.accent,
    contentWidthPt: A4_PT.width - m.left - m.right,
  };
}

export const DESIGN_FONT_FAMILY: Record<DesignFontId, string> = {
  inter: '"NumaInter", Inter, system-ui, sans-serif',
  lora: '"NumaLora", Georgia, serif',
  nunito: '"NumaNunito", system-ui, sans-serif',
  merriweather: '"NumaMerriweather", Georgia, serif',
};
const WEIGHT: Record<DesignFontId, Record<DesignWeight, number>> = {
  inter: { regular: 400, medium: 500, bold: 600 },
  lora: { regular: 400, medium: 500, bold: 600 },
  nunito: { regular: 400, medium: 500, bold: 600 },
  merriweather: { regular: 400, medium: 400, bold: 700 },
};
const FLEX: Record<DesignAlign, CSSProperties["alignItems"]> = { left: "flex-start", center: "center", right: "flex-end" };

const pt = (ctx: CanvasContext, v: number) => v * ctx.scale;
const color = (ctx: CanvasContext, c: DesignColor) => resolveDesignColor(c, ctx.accent, pdfColors);
function font(ctx: CanvasContext, which: "body" | "heading", weight: DesignWeight): CSSProperties {
  const id = ctx.design.theme.fonts[which];
  return { fontFamily: DESIGN_FONT_FAMILY[id], fontWeight: WEIGHT[id][weight] };
}

/** Estilo base de la hoja (fuente y tamaño del cuerpo). */
export function pageTextStyle(ctx: CanvasContext): CSSProperties {
  return {
    fontFamily: DESIGN_FONT_FAMILY[ctx.design.theme.fonts.body],
    fontSize: pt(ctx, ctx.design.theme.baseSizePt),
    color: pdfColors.text,
    lineHeight: 1.45,
  };
}

/** Lo que escribió la profesional en el bloque o, mientras lo edita, el campo. */
function written(ctx: CanvasContext, id: string, text: string): ReactNode {
  return ctx.editing?.id === id ? ctx.editing.field : text;
}

/** Texto gris de "dato faltante" que solo se ve en el editor (en el PDF, con "Ocultar", no hay nada). */
function Ghost({ ctx, children }: { ctx: CanvasContext; children: ReactNode }) {
  return (
    <span style={{ fontSize: pt(ctx, 8), color: pdfColors.muted, fontStyle: "italic", opacity: 0.7 }}>{children}</span>
  );
}

// ─── Bloques de zona y comunes ──────────────────────────────────────────────────

function Logo({ ctx, block }: { ctx: CanvasContext; block: Extract<DesignBlock, { type: "logo" }> }) {
  if (!ctx.branding.hasLogo) return <Ghost ctx={ctx}>Logo (cargalo en Ajustes)</Ghost>;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: FLEX[block.align] }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel, sin optimizador */}
      <img src="/api/professional/logo" alt="" draggable={false} style={{ height: pt(ctx, block.heightPt), width: "auto", maxWidth: "100%", objectFit: "contain" }} />
    </div>
  );
}

function Professional({ ctx, block }: { ctx: CanvasContext; block: Extract<DesignBlock, { type: "professional" }> }) {
  const lines = professionalBlockLines(ctx.branding.professional, block);
  return (
    <div style={{ textAlign: block.align, lineHeight: 1.3 }}>
      {lines.map((line, i) => (
        <div
          key={i}
          style={{
            ...font(ctx, "body", i === 0 ? block.weight : "regular"),
            fontSize: pt(ctx, i === 0 ? block.sizePt : Math.max(block.sizePt - 1.5, 6)),
            color: i === 0 ? color(ctx, block.color) : pdfColors.muted,
          }}
        >
          {line}
        </div>
      ))}
    </div>
  );
}

function TextView({ ctx, block, inZone }: { ctx: CanvasContext; block: Extract<DesignBlock, { type: "text" }>; inZone?: boolean }) {
  return (
    <div
      style={{
        marginTop: inZone ? 0 : pt(ctx, block.marginTopPt),
        padding: pt(ctx, block.paddingPt),
        background: block.background ? color(ctx, block.background) : undefined,
        border: block.borderWidthPt > 0 ? `${pt(ctx, block.borderWidthPt)}px solid ${color(ctx, block.borderColor)}` : undefined,
      }}
    >
      <p
        style={{
          ...font(ctx, "body", block.weight),
          fontSize: pt(ctx, block.sizePt),
          color: color(ctx, block.color),
          textAlign: block.align,
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          margin: 0,
        }}
      >
        {written(ctx, block.id, block.text)}
      </p>
    </div>
  );
}

export function CanvasZoneBlock({ ctx, block }: { ctx: CanvasContext; block: ZoneBlock }) {
  switch (block.type) {
    case "logo":
      return <Logo ctx={ctx} block={block} />;
    case "professional":
      return <Professional ctx={ctx} block={block} />;
    case "text":
      return <TextView ctx={ctx} block={block} inZone />;
    case "footerText": {
      const text = footerTextLine(block, { ...ctx.branding, issuedAt: ctx.issuedAt });
      return (
        <p
          style={{
            margin: 0,
            fontSize: pt(ctx, block.sizePt),
            color: color(ctx, block.color),
            textAlign: block.align,
            display: "-webkit-box",
            WebkitLineClamp: 2,
            WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}
        >
          {text}
        </p>
      );
    }
    case "pageNumber":
      return (
        <p style={{ margin: 0, fontSize: pt(ctx, block.sizePt), color: color(ctx, block.color), textAlign: block.align }}>
          {pageNumberText(1, 2, block.format)}
        </p>
      );
  }
}

// ─── Comidas ────────────────────────────────────────────────────────────────────

function MealTitle({ ctx, block, title }: { ctx: CanvasContext; block: MealsBlock; title: string }) {
  const text = <span style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 11) }}>{title}</span>;
  if (block.mealTitleStyle === "bar") {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: pt(ctx, 6), marginBottom: pt(ctx, 4) }}>
        <span style={{ width: pt(ctx, 3), height: pt(ctx, 12), background: ctx.accent, borderRadius: 1 }} />
        {text}
      </div>
    );
  }
  if (block.mealTitleStyle === "underline") {
    return (
      <div style={{ borderBottom: `${pt(ctx, 1)}px solid ${ctx.accent}`, paddingBottom: pt(ctx, 2), marginBottom: pt(ctx, 4) }}>
        {text}
      </div>
    );
  }
  return <div style={{ marginBottom: pt(ctx, 4) }}>{text}</div>;
}

function ItemRows({ ctx, block, items }: { ctx: CanvasContext; block: MealsBlock; items: MealItemView[] }) {
  const note: CSSProperties = { fontSize: pt(ctx, 8.5), color: pdfColors.muted, marginTop: pt(ctx, 1) };
  return (
    <>
      {items.map((item) => (
        <div
          key={item.id}
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            padding: `${pt(ctx, 4)}px 0`,
            borderBottom: `${Math.max(pt(ctx, 0.5), 0.5)}px solid ${pdfColors.border}`,
          }}
        >
          <div style={{ flex: 1, paddingRight: pt(ctx, 8) }}>
            <div>{item.recipe ? item.recipe.name : planItemLabel(item)}</div>
            {item.recipe ? <div style={note}>{planRecipeDetailText(item.recipe)}</div> : null}
            {block.showNotes && item.notes ? <div style={note}>{item.notes}</div> : null}
          </div>
          {!item.recipe && block.showQuantities ? (
            <div style={{ width: pt(ctx, item.measure ? 132 : 64), textAlign: "right", color: pdfColors.muted }}>
              {planItemQuantityText(item)}
            </div>
          ) : null}
        </div>
      ))}
    </>
  );
}

function WholeMeal({ ctx, block, meal, title }: { ctx: CanvasContext; block: MealsBlock; meal: MealView; title: string }) {
  return (
    <div style={{ marginTop: pt(ctx, 18) }}>
      <MealTitle ctx={ctx} block={block} title={title} />
      {meal.isOptions ? (
        <div style={{ fontSize: pt(ctx, 8.5), color: pdfColors.muted, margin: `${pt(ctx, 4)}px 0 ${pt(ctx, 2)}px` }}>Elegí una:</div>
      ) : null}
      <ItemRows ctx={ctx} block={block} items={meal.items} />
    </div>
  );
}

function PerDayMeal({ ctx, block, meal }: { ctx: CanvasContext; block: MealsBlock; meal: MealView }) {
  const days = WEEKDAYS.map((day) => ({ day, items: itemsForDay(meal, day) })).filter((d) => d.items.length > 0);
  if (days.length === 0) return null;
  return (
    <div style={{ marginTop: pt(ctx, 18) }}>
      <MealTitle ctx={ctx} block={block} title={meal.name} />
      {days.map(({ day, items }) => (
        <div key={day} style={{ marginTop: pt(ctx, 8) }}>
          <div
            style={{
              ...font(ctx, "heading", "bold"),
              fontSize: pt(ctx, 9.5),
              marginBottom: pt(ctx, 2),
              color: block.dayTitleStyle === "accent" ? ctx.accent : pdfColors.text,
            }}
          >
            {WEEKDAY_LABELS[day].long}
          </div>
          <ItemRows ctx={ctx} block={block} items={items} />
        </div>
      ))}
    </div>
  );
}

export function Meals({ ctx, block }: { ctx: CanvasContext; block: MealsBlock }) {
  if (block.layout === "formal") return <FormalMealsView ctx={ctx} block={block} />;
  if (block.layout && block.layout !== "list") return <StyledMeals ctx={ctx} block={block} layout={block.layout} />;
  const meals = ctx.input.meals;
  const weekly = computeWeeklyTotals(meals);
  const totals = weekly.isWeekly
    ? { label: "Promedio diario", macros: weekly.weeklyAverage }
    : { label: "Total del plan", macros: weekly.days.MON.macros };
  return (
    <div style={{ marginTop: pt(ctx, block.marginTopPt) }}>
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
        <div
          style={{
            marginTop: pt(ctx, 22),
            padding: `${pt(ctx, 10)}px ${pt(ctx, 10)}px ${pt(ctx, 10)}px ${pt(ctx, 12)}px`,
            background: pdfColors.subtle,
            border: `0.5px solid ${pdfColors.border}`,
            borderLeft: `${pt(ctx, 3)}px solid ${ctx.accent}`,
            borderRadius: pt(ctx, 6),
          }}
        >
          <div style={{ fontSize: pt(ctx, 8.5), color: pdfColors.muted, marginBottom: pt(ctx, 2) }}>{totals.label}</div>
          <div style={{ fontSize: pt(ctx, 10), fontWeight: 500 }}>{formatMacrosLine(totals.macros)}</div>
        </div>
      ) : null}
    </div>
  );
}

// ─── Comidas: editorial, tarjetas y semana (mismas medidas que pdf-blocks.tsx) ───────────────

type MealsProps = { ctx: CanvasContext; block: MealsBlock };

function PlainItems({ ctx, block, items, narrow, size }: MealsProps & { items: MealItemView[]; narrow?: boolean; size?: number }) {
  const small: CSSProperties = { fontSize: pt(ctx, narrow ? 7 : 8.5), color: pdfColors.muted, marginTop: pt(ctx, 0.5) };
  const fontSize = size ? pt(ctx, size) : undefined;
  return (
    <>
      {items.map((item) => {
        const quantity = !item.recipe && block.showQuantities ? planItemQuantityText(item) : "";
        return (
          <div key={item.id} style={{ display: "flex", flexDirection: narrow ? "column" : "row", justifyContent: "space-between", padding: `${pt(ctx, narrow ? 2 : 2.5)}px 0`, fontSize }}>
            <div style={narrow ? { overflowWrap: "anywhere" } : { flex: 1, paddingRight: pt(ctx, 8) }}>
              <div>{item.recipe ? item.recipe.name : planItemLabel(item)}</div>
              {item.recipe ? <div style={small}>{planRecipeDetailText(item.recipe)}</div> : null}
              {block.showNotes && item.notes ? <div style={small}>{item.notes}</div> : null}
            </div>
            {quantity ? <div style={narrow ? { ...small, marginTop: 0 } : { maxWidth: pt(ctx, 132), textAlign: "right", color: pdfColors.muted }}>{quantity}</div> : null}
          </div>
        );
      })}
    </>
  );
}

function DayName({ ctx, block, children }: MealsProps & { children: string }) {
  return (
    <div style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 9), marginBottom: pt(ctx, 2), color: block.dayTitleStyle === "accent" ? mealsPalette(ctx.accent).ink : pdfColors.text }}>
      {children}
    </div>
  );
}

function EditorialMeal({ ctx, block, group }: MealsProps & { group: MealGroup }) {
  const { line, ink } = mealsPalette(ctx.accent);
  return (
    <div style={{ display: "flex", marginTop: pt(ctx, 14), paddingTop: pt(ctx, 10), borderTop: `${pt(ctx, 1)}px solid ${line}` }}>
      <div style={{ width: pt(ctx, MEALS_PT.nameColumn), flexShrink: 0, paddingRight: pt(ctx, 12) }}>
        <div style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 15), lineHeight: 1.2, color: ink }}>{group.meal.name}</div>
        {group.hints.map((h) => (
          <div key={h} style={{ fontSize: pt(ctx, 8.5), color: pdfColors.muted, marginTop: pt(ctx, 2) }}>{h}</div>
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        {group.days ? (
          group.days.map((d, i) => (
            <div key={d.day} style={{ marginTop: pt(ctx, i === 0 ? 2 : 9) }}>
              <DayName ctx={ctx} block={block}>{d.label}</DayName>
              <PlainItems ctx={ctx} block={block} items={d.items} />
            </div>
          ))
        ) : (
          <PlainItems ctx={ctx} block={block} items={group.meal.items} />
        )}
      </div>
    </div>
  );
}

function CardsMeal({ ctx, block, group }: MealsProps & { group: MealGroup }) {
  const { tint, ink } = mealsPalette(ctx.accent);
  const card: CSSProperties = { background: tint, borderRadius: pt(ctx, MEALS_PT.cardRadius), padding: pt(ctx, MEALS_PT.cardPadding) };
  const title = (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: pt(ctx, 4) }}>
      <div style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 13), lineHeight: 1.25, color: ink }}>{group.meal.name}</div>
      {group.hints.length ? <div style={{ fontSize: pt(ctx, 8.5), color: pdfColors.muted }}>{group.hints.join(" · ")}</div> : null}
    </div>
  );
  if (!group.days) {
    return (
      <div style={{ ...card, marginTop: pt(ctx, MEALS_PT.cardGap) }}>
        {title}
        <PlainItems ctx={ctx} block={block} items={group.meal.items} />
      </div>
    );
  }
  return (
    <div style={{ marginTop: pt(ctx, 16) }}>
      {title}
      {pairs(group.days).map((pair) => (
        <div key={pair[0]!.day} style={{ display: "flex", gap: pt(ctx, MEALS_PT.cardGap), padding: `${pt(ctx, MEALS_PT.cardGap / 2)}px 0` }}>
          {pair.map((d) => (
            <div key={d.day} style={{ ...card, width: pt(ctx, (ctx.contentWidthPt - MEALS_PT.cardGap) / 2) }}>
              <DayName ctx={ctx} block={block}>{d.label}</DayName>
              <PlainItems ctx={ctx} block={block} items={d.items} size={9} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function WeekMeals({ ctx, block, groups }: MealsProps & { groups: MealGroup[] }) {
  const { tint, line, ink, onAccent } = mealsPalette(ctx.accent);
  const columns = weekColumns(groups);
  const cell: CSSProperties = { flex: 1, minWidth: 0, padding: `0 ${pt(ctx, 4)}px` };
  return (
    <div style={{ marginTop: pt(ctx, 14) }}>
      {columns.length ? (
        <div style={{ display: "flex", background: ctx.accent, borderRadius: pt(ctx, 5), padding: `${pt(ctx, 4)}px 0` }}>
          <div style={{ width: pt(ctx, MEALS_PT.weekNameColumn), flexShrink: 0 }} />
          {columns.map((day) => (
            <div key={day} style={{ ...cell, ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 8), color: onAccent }}>{WEEKDAY_LABELS[day].long}</div>
          ))}
        </div>
      ) : null}
      {groups.map((g, i) => (
        <div key={g.meal.id} style={{ display: "flex", padding: `${pt(ctx, 7)}px 0`, borderTop: i > 0 || !columns.length ? `${Math.max(pt(ctx, 0.75), 0.5)}px solid ${line}` : undefined }}>
          <div style={{ width: pt(ctx, MEALS_PT.weekNameColumn), flexShrink: 0, padding: `0 ${pt(ctx, 4)}px`, overflowWrap: "anywhere" }}>
            <div style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 8.5), lineHeight: 1.25, color: ink }}>{g.meal.name}</div>
            {g.hints.map((h) => (
              <div key={h} style={{ fontSize: pt(ctx, 7), color: pdfColors.muted, marginTop: pt(ctx, 1) }}>{h}</div>
            ))}
          </div>
          {g.days ? (
            columns.map((day) => (
              <div key={day} style={cell}>
                <PlainItems ctx={ctx} block={block} items={g.days!.find((d) => d.day === day)?.items ?? []} narrow size={8} />
              </div>
            ))
          ) : (
            <div style={{ flex: 1, minWidth: 0, background: tint, borderRadius: pt(ctx, 5), padding: `${pt(ctx, 3)}px ${pt(ctx, 8)}px` }}>
              <PlainItems ctx={ctx} block={block} items={g.meal.items} size={8.5} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function StyledMeals({ ctx, block, layout }: MealsProps & { layout: "editorial" | "cards" | "week" }) {
  const groups = mealGroups(ctx.input.meals);
  const totals = mealsTotals(ctx.input.meals);
  const { line, onAccent } = mealsPalette(ctx.accent);
  const filled = layout === "cards";
  return (
    <div style={{ marginTop: pt(ctx, block.marginTopPt) }}>
      {layout === "week" ? (
        <WeekMeals ctx={ctx} block={block} groups={groups} />
      ) : (
        groups.map((g) => (layout === "cards" ? <CardsMeal key={g.meal.id} ctx={ctx} block={block} group={g} /> : <EditorialMeal key={g.meal.id} ctx={ctx} block={block} group={g} />))
      )}
      {block.showTotals && totals.macros ? (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            marginTop: pt(ctx, 14),
            fontSize: pt(ctx, 10),
            color: filled ? onAccent : pdfColors.text,
            ...(filled
              ? { background: ctx.accent, borderRadius: pt(ctx, MEALS_PT.cardRadius), padding: pt(ctx, MEALS_PT.cardPadding) }
              : { borderTop: `${pt(ctx, 1)}px solid ${line}`, paddingTop: pt(ctx, 10) }),
          }}
        >
          <span style={font(ctx, "heading", "bold")}>{totals.label}</span>
          <span>{formatMacrosLine(totals.macros)}</span>
        </div>
      ) : null}
    </div>
  );
}

// ─── Bloques de cuerpo ──────────────────────────────────────────────────────────

function SectionTitle({ ctx, style, children }: { ctx: CanvasContext; style: "bar" | "plain" | "accent"; children: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: pt(ctx, 6), marginTop: pt(ctx, 16), marginBottom: pt(ctx, 2) }}>
      {style === "bar" ? <span style={{ width: pt(ctx, 3), height: pt(ctx, 10), background: ctx.accent, borderRadius: 1 }} /> : null}
      <span style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 9), color: style === "accent" ? ctx.accent : pdfColors.text }}>
        {children}
      </span>
    </div>
  );
}

function Unavailable({ ctx, marginTop }: { ctx: CanvasContext; marginTop: number }) {
  return <div style={{ marginTop: pt(ctx, marginTop), fontSize: pt(ctx, 9), color: pdfColors.muted }}>{resolveMissingText(null, "showUnavailable")}</div>;
}

function Signature({ ctx, block }: { ctx: CanvasContext; block: Extract<BodyBlock, { type: "signature" }> }) {
  const lines = professionalSignatureLines(ctx.branding.professional);
  if (!ctx.branding.hasSignature && block.ifMissing === "hide") return <Ghost ctx={ctx}>Firma (sin imagen en Ajustes: no se imprime)</Ghost>;
  const justify = block.align === "left" ? "flex-start" : block.align === "center" ? "center" : "flex-end";
  return (
    <div style={{ display: "flex", justifyContent: justify, marginTop: pt(ctx, 32) }}>
      <div style={{ width: pt(ctx, 180), textAlign: "center", lineHeight: 1.3 }}>
        {ctx.branding.hasSignature ? (
          <div
            style={{
              height: pt(ctx, 45),
              marginBottom: pt(ctx, 2),
              display: "grid",
              placeItems: "center",
              fontSize: pt(ctx, 9),
              color: pdfColors.muted,
              fontStyle: "italic",
            }}
          >
            Firma
          </div>
        ) : null}
        <div style={{ borderTop: `${Math.max(pt(ctx, 0.75), 0.5)}px solid ${pdfColors.text}`, marginBottom: pt(ctx, 4) }} />
        <div style={{ fontSize: pt(ctx, 10), fontWeight: 500 }}>{lines.nameLine}</div>
        {block.showLicense && lines.licenseLine ? <div style={{ fontSize: pt(ctx, 9) }}>{lines.licenseLine}</div> : null}
      </div>
    </div>
  );
}

function ImageView({ ctx, block }: { ctx: CanvasContext; block: Extract<BodyBlock, { type: "image" }> }) {
  const asset = ctx.assets.get(block.assetId);
  const width = (ctx.contentWidthPt * block.widthPct) / 100;
  const height = asset ? (width * asset.height) / asset.width : width * 0.5;
  return (
    <div style={{ marginTop: pt(ctx, block.marginTopPt), display: "flex", flexDirection: "column", alignItems: FLEX[block.align] }}>
      {asset ? (
        // eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel, sin optimizador
        <img src={`/api/disenos/imagenes/${block.assetId}`} alt="" draggable={false} style={{ width: pt(ctx, width), height: pt(ctx, height), objectFit: "contain" }} />
      ) : (
        <div style={{ width: pt(ctx, width), height: pt(ctx, height), background: pdfColors.subtle, display: "grid", placeItems: "center" }}>
          <Ghost ctx={ctx}>Imagen no disponible</Ghost>
        </div>
      )}
    </div>
  );
}

// ─── Diseño formal (mismas medidas que pdf-blocks.tsx) ───────────────────────────

const formalText = (ctx: CanvasContext): CSSProperties => ({ fontSize: pt(ctx, ctx.design.theme.baseSizePt), color: FORMAL.ink });

function FormalHead({ ctx, children }: { ctx: CanvasContext; children: ReactNode }) {
  return (
    <div
      style={{
        ...font(ctx, "heading", "bold"),
        fontSize: pt(ctx, ctx.design.theme.baseSizePt + FORMAL.headExtra),
        lineHeight: 1.2,
        color: FORMAL.ink,
        paddingBottom: pt(ctx, 4),
        borderBottom: `${Math.max(pt(ctx, 0.75), 0.5)}px solid ${FORMAL.ink}`,
        marginBottom: pt(ctx, 7),
      }}
    >
      {children}
    </div>
  );
}

function FormalBody({ ctx, children }: { ctx: CanvasContext; children: string }) {
  return bodyLines(children).map((line, i) => (
    <div key={i} style={{ ...formalText(ctx), display: "flex" }}>
      {line.bullet ? <span style={{ width: pt(ctx, 12), flexShrink: 0 }}>•</span> : null}
      <span>{line.text || "\u00a0"}</span>
    </div>
  ));
}

function PlanHeading({ ctx, block }: { ctx: CanvasContext; block: Extract<BodyBlock, { type: "planHeading" }> }) {
  const [name, ...rest] = professionalBlockLines(ctx.branding.professional, { showTitle: true, showLicense: true, layout: "stacked", ifMissing: "hide" });
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginTop: pt(ctx, block.marginTopPt), color: FORMAL.ink }}>
      <div style={{ flex: 1, minWidth: 0, paddingRight: pt(ctx, 20) }}>
        <div style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, FORMAL.nameSize), lineHeight: 1.15, letterSpacing: pt(ctx, -0.5) }}>{ctx.input.patientName}</div>
        <div style={{ fontSize: pt(ctx, FORMAL.planSize), lineHeight: 1.35, marginTop: pt(ctx, 3) }}>{ctx.input.planTitle}</div>
      </div>
      <div style={{ maxWidth: "42%", paddingTop: pt(ctx, 4), textAlign: "right", fontSize: pt(ctx, FORMAL.sideSize), color: FORMAL.soft }}>
        {block.showLogo && ctx.branding.hasLogo ? (
          <div style={{ marginBottom: pt(ctx, 6) }}>
            <Logo ctx={ctx} block={{ id: block.id, type: "logo", heightPt: FORMAL.logoHeight, align: "right" }} />
          </div>
        ) : null}
        {name ? <div style={{ ...font(ctx, "body", "bold"), color: FORMAL.ink }}>{name}</div> : null}
        {rest.map((line) => (
          <div key={line}>{line}</div>
        ))}
        {block.showDate ? <div>{formatIssueDate(ctx.issuedAt, "long", ctx.branding.timeZone)}</div> : null}
      </div>
    </div>
  );
}

function PatientData({ ctx, block }: { ctx: CanvasContext; block: Extract<BodyBlock, { type: "patientData" }> }) {
  const columns = patientDataColumns(block, ctx.input, ctx.branding.timeZone);
  if (columns.length === 0) return <Ghost ctx={ctx}>Peso, altura y macros (sin datos: no se imprime)</Ghost>;
  return (
    <div style={{ marginTop: pt(ctx, block.marginTopPt) }}>
      <FormalHead ctx={ctx}>{written(ctx, block.id, block.title)}</FormalHead>
      <div style={{ ...formalText(ctx), display: "flex" }}>
        {columns.map((rows, i) => (
          <div key={i} style={{ width: "50%", paddingRight: pt(ctx, 10) }}>
            {rows.map((r) => (
              <div key={r.label}>
                <span style={font(ctx, "body", "bold")}>{r.label}:</span> {r.value}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function FormalMealsView({ ctx, block }: MealsProps) {
  const layout = formalMeals(ctx.input.meals, block);
  const totals = block.showTotals ? mealsTotals(ctx.input.meals) : null;
  const row = (gap: number): CSSProperties => ({ display: "flex", marginBottom: pt(ctx, gap) });
  const strong = (width: number): CSSProperties => ({ ...font(ctx, "heading", "bold"), width: pt(ctx, width), flexShrink: 0, paddingRight: pt(ctx, 8) });
  const line: CSSProperties = { display: "flex", padding: `${pt(ctx, 0.6)}px 0` };
  return (
    <div style={{ ...formalText(ctx), marginTop: pt(ctx, block.marginTopPt) }}>
      <FormalHead ctx={ctx}>Plan de comidas</FormalHead>
      {layout.kind === "daily"
        ? layout.meals.map((m) => (
            <div key={m.id} style={row(9)}>
              <div style={strong(FORMAL.mealColumn)}>{m.name}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {m.isOptions ? <div style={{ color: FORMAL.soft }}>Elegí una:</div> : null}
                {m.items.map((item) => (
                  <div key={item.id} style={line}>
                    {block.showQuantities ? <div style={{ width: pt(ctx, layout.quantityColumn), flexShrink: 0, paddingRight: pt(ctx, 6) }}>{item.quantity}</div> : null}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div>{item.name}</div>
                      {item.details.map((d) => (
                        <div key={d} style={{ fontSize: pt(ctx, 9), color: FORMAL.soft }}>{d}</div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        : layout.days.map((d) => (
            <div key={d.id} style={row(10)}>
              <div style={strong(FORMAL.dayColumn)}>{d.label}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {d.meals.map((m) => (
                  <div key={m.id} style={line}>
                    <div style={{ width: pt(ctx, FORMAL.dayMealColumn), flexShrink: 0, paddingRight: pt(ctx, 6), color: FORMAL.soft }}>{m.name}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>{m.text}</div>
                  </div>
                ))}
              </div>
            </div>
          ))}
      {totals?.macros ? (
        <div>
          <span style={font(ctx, "body", "bold")}>{totals.label}:</span> {formatMacrosLine(totals.macros)}
        </div>
      ) : null}
    </div>
  );
}

/** «Paciente: Ana»: la etiqueta la escribe la profesional; el dato sale del plan. */
function Labelled({ ctx, block, value }: { ctx: CanvasContext; block: { id: string; label: string }; value: string }) {
  if (ctx.editing?.id !== block.id) return block.label ? `${block.label} ${value}` : value;
  return (
    <>
      {ctx.editing.field} {value}
    </>
  );
}

export function CanvasBodyBlock({ ctx, block }: { ctx: CanvasContext; block: BodyBlock }): ReactNode {
  const input = ctx.input;
  switch (block.type) {
    case "logo":
      return <Logo ctx={ctx} block={block} />;
    case "professional":
      return <Professional ctx={ctx} block={block} />;
    case "text":
      return <TextView ctx={ctx} block={block} />;
    case "planTitle":
      return (
        <div
          style={{
            ...font(ctx, "heading", block.weight),
            marginTop: pt(ctx, block.marginTopPt),
            fontSize: pt(ctx, block.sizePt),
            lineHeight: 1.2,
            color: color(ctx, block.color),
            textAlign: block.align,
          }}
        >
          {input.planTitle}
        </div>
      );
    case "planHeading":
      return <PlanHeading ctx={ctx} block={block} />;
    case "patientData":
      return <PatientData ctx={ctx} block={block} />;
    case "patientName":
      return (
        <div style={{ marginTop: pt(ctx, block.marginTopPt), fontSize: pt(ctx, block.sizePt), color: color(ctx, block.color), textAlign: block.align }}>
          <Labelled ctx={ctx} block={block} value={input.patientName} />
        </div>
      );
    case "issueDate": {
      const date = formatIssueDate(ctx.issuedAt, block.format, ctx.branding.timeZone);
      return (
        <div style={{ marginTop: pt(ctx, block.marginTopPt), fontSize: pt(ctx, block.sizePt), color: color(ctx, block.color), textAlign: block.align }}>
          <Labelled ctx={ctx} block={block} value={date} />
        </div>
      );
    }
    case "meals":
      return <Meals ctx={ctx} block={block} />;
    case "planSections": {
      const sections = selectPlanSections(input.sections ?? [], block);
      if (sections.length === 0) {
        return block.ifMissing === "showUnavailable" ? (
          <Unavailable ctx={ctx} marginTop={block.marginTopPt + 16} />
        ) : (
          <Ghost ctx={ctx}>Textos del plan (ninguno coincide: no se imprime)</Ghost>
        );
      }
      const { titleStyle } = block;
      if (titleStyle === "rule") {
        return (
          <div style={{ marginTop: pt(ctx, block.marginTopPt) }}>
            {sections.map((s, i) => (
              <div key={`${i}-${s.title}`} style={{ marginTop: pt(ctx, FORMAL.sectionGap) }}>
                <FormalHead ctx={ctx}>{s.title}</FormalHead>
                <FormalBody ctx={ctx}>{s.body}</FormalBody>
              </div>
            ))}
          </div>
        );
      }
      return (
        <div style={{ marginTop: pt(ctx, block.marginTopPt) }}>
          {sections.map((s, i) => (
            <div key={`${i}-${s.title}`}>
              <SectionTitle ctx={ctx} style={titleStyle}>
                {s.title}
              </SectionTitle>
              <div style={{ fontSize: pt(ctx, 9), color: pdfColors.muted, whiteSpace: "pre-wrap" }}>{s.body}</div>
            </div>
          ))}
        </div>
      );
    }
    case "planNotes": {
      const notes = resolveMissingText(input.planNotes, block.ifMissing);
      if (notes === null) return <Ghost ctx={ctx}>Notas del plan (sin notas: no se imprime)</Ghost>;
      if (block.titleStyle === "rule") {
        return (
          <div style={{ marginTop: pt(ctx, block.marginTopPt + FORMAL.sectionGap) }}>
            <FormalHead ctx={ctx}>{written(ctx, block.id, block.title)}</FormalHead>
            <FormalBody ctx={ctx}>{notes}</FormalBody>
          </div>
        );
      }
      return (
        <div style={{ marginTop: pt(ctx, block.marginTopPt) }}>
          <div style={{ ...font(ctx, "heading", "bold"), fontSize: pt(ctx, 9), marginTop: pt(ctx, 16), marginBottom: pt(ctx, 2) }}>{written(ctx, block.id, block.title)}</div>
          <div style={{ fontSize: pt(ctx, 9), color: pdfColors.muted, whiteSpace: "pre-wrap" }}>{notes}</div>
        </div>
      );
    }
    case "signature":
      return <Signature ctx={ctx} block={block} />;
    case "image":
      return <ImageView ctx={ctx} block={block} />;
    case "divider":
      return (
        <div
          style={{
            height: Math.max(pt(ctx, block.thicknessPt), 0.5),
            background: color(ctx, block.color),
            margin: `${pt(ctx, block.marginVerticalPt)}px 0`,
          }}
        />
      );
    case "spacer":
      return <div style={{ height: pt(ctx, block.heightPt) }} />;
  }
}

// ─── Hoja ───────────────────────────────────────────────────────────────────────

/** Fila de cabecera o pie: con un bloque, por su `align`; con varios, repartidos (space-between). */
export function zoneRowStyle(ctx: CanvasContext, blocks: readonly ZoneBlock[]): CSSProperties {
  const only = blocks.length === 1 ? blocks[0] : null;
  const justify = only && "align" in only ? FLEX[only.align] : "space-between";
  return { display: "flex", justifyContent: justify as CSSProperties["justifyContent"], alignItems: "center", gap: pt(ctx, 12) };
}

export function headerBandStyle(ctx: CanvasContext): CSSProperties {
  const { header, page } = ctx.design;
  const m = page.marginsPt;
  if (header.background === "none") return {};
  return {
    marginTop: -pt(ctx, m.top),
    marginLeft: -pt(ctx, m.left),
    marginRight: -pt(ctx, m.right),
    paddingTop: pt(ctx, m.top),
    paddingLeft: pt(ctx, m.left),
    paddingRight: pt(ctx, m.right),
    paddingBottom: pt(ctx, 14),
    background: color(ctx, header.background),
  };
}

export function accentRuleStyle(ctx: CanvasContext): CSSProperties {
  return { height: pt(ctx, 2), background: ctx.accent, marginTop: pt(ctx, 14) };
}

export function footerStyle(ctx: CanvasContext): CSSProperties {
  const { footer, page } = ctx.design;
  const m = page.marginsPt;
  return {
    position: "absolute",
    left: pt(ctx, m.left),
    right: pt(ctx, m.right),
    bottom: pt(ctx, m.bottom),
    ...(footer.topRule ? { paddingTop: pt(ctx, 6), borderTop: `0.5px solid ${pdfColors.border}` } : {}),
  };
}

/** Padding de la hoja: márgenes + reserva del pie (igual que el PDF). */
export function pagePaddingStyle(ctx: CanvasContext): CSSProperties {
  const m = ctx.design.page.marginsPt;
  return {
    paddingTop: pt(ctx, m.top),
    paddingRight: pt(ctx, m.right),
    paddingLeft: pt(ctx, m.left),
    paddingBottom: pt(ctx, m.bottom + (ctx.design.footer.blocks.length ? FOOTER_RESERVE_PT : 0)),
  };
}

/** Hoja completa estática (miniatura). La primera hoja: el contenido que no entra se recorta. */
export function CanvasStaticPage({ ctx }: { ctx: CanvasContext }) {
  const { header, body, footer } = ctx.design;
  return (
    <div
      style={{
        ...pageTextStyle(ctx),
        ...pagePaddingStyle(ctx),
        position: "relative",
        width: pt(ctx, A4_PT.width),
        height: pt(ctx, A4_PT.height),
        overflow: "hidden",
        background: "#fff",
      }}
    >
      {header.blocks.length || header.accentRule ? (
        <div style={{ ...headerBandStyle(ctx), marginBottom: header.repeat === "everyPage" ? pt(ctx, 8) : 0 }}>
          {header.blocks.length ? (
            <div style={zoneRowStyle(ctx, header.blocks)}>
              {header.blocks.map((b) => (
                <div key={b.id} style={header.blocks.length > 1 ? { flexShrink: 1, minWidth: 0 } : { flexGrow: 1 }}>
                  <CanvasZoneBlock ctx={ctx} block={b} />
                </div>
              ))}
            </div>
          ) : null}
          {header.accentRule ? <div style={accentRuleStyle(ctx)} /> : null}
        </div>
      ) : null}
      <div>
        {body.blocks.map((b) => (
          <div key={b.id}>
            <CanvasBodyBlock ctx={ctx} block={b} />
          </div>
        ))}
      </div>
      {/* Lo que no entra sigue en la hoja 2: se deshace antes del margen de abajo, que queda limpio. */}
      <div
        style={{
          position: "absolute",
          insetInline: 0,
          bottom: 0,
          height: pt(ctx, 28) + Number(pagePaddingStyle(ctx).paddingBottom),
          background: `linear-gradient(to top, #fff calc(100% - ${pt(ctx, 18)}px), rgb(255 255 255 / 0))`,
        }}
      />
      {footer.blocks.length || footer.topRule ? (
        <div style={{ ...footerStyle(ctx), background: "#fff" }}>
          {footer.blocks.length ? (
            <div style={zoneRowStyle(ctx, footer.blocks)}>
              {footer.blocks.map((b) => (
                <div key={b.id} style={footer.blocks.length > 1 ? { flexShrink: 1, minWidth: 0 } : { flexGrow: 1 }}>
                  <CanvasZoneBlock ctx={ctx} block={b} />
                </div>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
