import "server-only";
// HU-032a (SDD 7.2–7.6): PDF del plan con un diseño del consultorio. Documento A4 con cabecera en el
// flujo (fija si se repite, P7), cuerpo en el orden del diseño y pie fijo absoluto (P9). Los fallos
// que react-pdf no avisa (imágenes rotas, P11) se detectan antes de renderizar.
import { Document, Page, View, renderToBuffer } from "@react-pdf/renderer";
import { detectSignatureImageMime, isPdfDrawableImageMime, professionalDisplayName } from "@nutri-bot/core";
import {
  collectDesignAssetIds,
  parseDocumentDesign,
  readImageDimensions,
  type DesignAlign,
  type DocumentDesignV1,
} from "@nutri-bot/core/document-design";
import { pdfColors } from "@/lib/pdf-theme";
import { A4_WIDTH_PT, BodyBlockView, LINE_HEIGHT, ZoneBlockView, accentFor, colorOf, type DesignRenderContext } from "./pdf-blocks";
import { designFontFamily } from "./pdf-fonts";
import { DesignRenderError } from "./design-render-error";
import type { DesignAssets, DesignBranding, DesignedPlanPdfInput } from "./types";

export type { DesignAssets, DesignBranding, DesignedPlanPdfInput } from "./types";

/** Punto de inyección para los tests (espía de renderToBuffer, SDD 13.4). */
export const designPdfRenderer = { renderToBuffer };

/** Lugar que se reserva abajo para el pie absoluto. */
const FOOTER_RESERVE_PT = 36;

const JUSTIFY: Record<DesignAlign, "flex-start" | "center" | "flex-end"> = {
  left: "flex-start",
  center: "center",
  right: "flex-end",
};

function ZoneRow({ ctx, blocks }: { ctx: DesignRenderContext; blocks: DocumentDesignV1["header"]["blocks"] }) {
  // Con un solo bloque, se alinea por su `align`; con varios, se reparten (space-between).
  const only = blocks.length === 1 ? blocks[0] : null;
  const align = only && "align" in only ? JUSTIFY[only.align] : "space-between";
  return (
    <View style={{ flexDirection: "row", justifyContent: align, alignItems: "center", gap: 12 }}>
      {blocks.map((b) => (
        <View key={b.id} style={blocks.length > 1 ? { flexShrink: 1 } : { flexGrow: 1 }}>
          <ZoneBlockView ctx={ctx} block={b} />
        </View>
      ))}
    </View>
  );
}

function Header({ ctx }: { ctx: DesignRenderContext }) {
  const { header, page } = ctx.design;
  if (header.blocks.length === 0 && !header.accentRule) return null;
  const m = page.marginsPt;
  const band =
    header.background !== "none"
      ? {
          // P8: fondo de borde a borde con márgenes negativos y padding igual al margen.
          marginTop: -m.top,
          marginLeft: -m.left,
          marginRight: -m.right,
          paddingTop: m.top,
          paddingLeft: m.left,
          paddingRight: m.right,
          paddingBottom: 14,
          backgroundColor: colorOf(ctx, header.background),
        }
      : {};
  return (
    <View fixed={header.repeat === "everyPage"} style={{ ...band, marginBottom: header.repeat === "everyPage" ? 8 : 0 }}>
      {header.blocks.length ? <ZoneRow ctx={ctx} blocks={header.blocks} /> : null}
      {header.accentRule ? <View style={{ height: 2, backgroundColor: ctx.accent, marginTop: 14 }} /> : null}
    </View>
  );
}

function Footer({ ctx }: { ctx: DesignRenderContext }) {
  const { footer, page } = ctx.design;
  if (footer.blocks.length === 0 && !footer.topRule) return null;
  const m = page.marginsPt;
  return (
    <View
      fixed
      style={{
        position: "absolute",
        left: m.left,
        right: m.right,
        bottom: m.bottom,
        ...(footer.topRule ? { paddingTop: 6, borderTopWidth: 0.5, borderTopColor: pdfColors.border } : {}),
      }}
    >
      {footer.blocks.length ? <ZoneRow ctx={ctx} blocks={footer.blocks} /> : null}
    </View>
  );
}

export function DesignedPlanDocument({
  design,
  input,
  branding,
  assets,
}: {
  design: DocumentDesignV1;
  input: DesignedPlanPdfInput;
  branding: DesignBranding;
  assets: DesignAssets;
}) {
  const m = design.page.marginsPt;
  const ctx: DesignRenderContext = {
    design,
    input,
    branding,
    assets,
    accent: accentFor(design, branding),
    contentWidth: A4_WIDTH_PT - m.left - m.right,
  };
  return (
    <Document title={input.planTitle} author={professionalDisplayName(branding.professional)}>
      <Page
        size="A4"
        style={{
          paddingTop: m.top,
          paddingRight: m.right,
          paddingLeft: m.left,
          paddingBottom: m.bottom + (design.footer.blocks.length ? FOOTER_RESERVE_PT : 0),
          fontFamily: designFontFamily(design.theme.fonts.body),
          fontSize: design.theme.baseSizePt,
          color: pdfColors.text,
        }}
      >
        <Header ctx={ctx} />
        {/* lineHeight va en un View de contenido, nunca en <Page> (rompe el pie fixed, pdf-common.tsx), y con su
            fontSize: react-pdf lo resuelve en pt en el nodo que lo declara (sin él, sobre 18 pt). */}
        <View style={{ fontSize: design.theme.baseSizePt, lineHeight: LINE_HEIGHT }}>
          {design.body.blocks.map((b) => (
            <BodyBlockView key={b.id} ctx={ctx} block={b} />
          ))}
        </View>
        <Footer ctx={ctx} />
      </Page>
    </Document>
  );
}

/** Cada imagen de un diseño tiene que estar en `assets` (del consultorio) y sus bytes coincidir con lo guardado. */
export function assertAssets(ids: readonly string[], assets: DesignAssets): void {
  for (const id of ids) {
    const a = assets.get(id);
    if (!a) throw new DesignRenderError("asset_missing");
    if (!isPdfDrawableImageMime(a.mimeType) || detectSignatureImageMime(a.data) !== a.mimeType) {
      throw new DesignRenderError("asset_unreadable");
    }
    const dims = readImageDimensions(a.data, a.mimeType);
    if (!dims || dims.width !== a.width || dims.height !== a.height) throw new DesignRenderError("asset_unreadable");
  }
}

/** Lanza DesignRenderError si el diseño no se puede renderizar (SDD 7.6). */
export async function renderDesignedPlanPdf(
  design: unknown,
  input: DesignedPlanPdfInput,
  branding: DesignBranding,
  assets: DesignAssets,
): Promise<Buffer> {
  const parsed = parseDocumentDesign(design);
  if (!parsed.ok) throw new DesignRenderError("content_invalid");
  assertAssets(collectDesignAssetIds(parsed.content), assets);
  try {
    return await designPdfRenderer.renderToBuffer(
      <DesignedPlanDocument design={parsed.content} input={input} branding={branding} assets={assets} />,
    );
  } catch {
    throw new DesignRenderError("render_exception");
  }
}
