// PDF de un lienzo libre: cada elemento donde está en la pantalla. Los renglones los corta core (text-layout.ts) con las
// medidas de la misma letra, y los dibujos son los mismos trazos que se ven en el editor. Solo lo importan módulos de
// servidor (usa node:fs); sin "server-only" para poder probarlo.
import fs from "node:fs";
import path from "node:path";
import { Document, Font, Image, Page, Path, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import {
  FREE_LIST_GAP,
  FREE_LIST_INDENT,
  FREE_PAGE,
  FREE_PAPER_BLEED,
  collectContentAssetIds,
  drawFreeLine,
  drawFreePaper,
  drawFreeShape,
  drawFreeTexture,
  isFreeDesign,
  layoutFreeText,
  parseDesignContent,
  type FreeDesign,
  type FreeElement,
  type FreePage,
  type FreePath,
  type FreeText,
} from "@nutri-bot/core/document-design";
import { DesignRenderError } from "@/lib/document-design/design-render-error";
import { assertAssets, type DesignAssets } from "@/lib/document-design/render-plan-design";
import { FONT_FAMILY, pdfImageSrc } from "@/lib/pdf-common";
import { FREE_FONTS, FREE_FONT_LIST, freeFontWeight } from "./fonts";

/** Lo que se usa de la letra ya cargada (fontkit). */
type FontData = {
  unitsPerEm: number;
  ascent: number;
  descent: number;
  layout: (text: string) => { advanceWidth: number; glyphs: unknown[] };
  hasGlyphForCodePoint: (codePoint: number) => boolean;
};
type LoadedFont = { family: string; weight: number; data: FontData };
type Fonts = Map<string, LoadedFont>;

const FONT_DIR = path.join(process.cwd(), "public/fonts");
let families: Map<string, string> | null = null;

/** Registra todas una sola vez. Si falta un archivo, esa letra sale en la de siempre: el PDF no deja de generarse. */
function registeredFamilies(): Map<string, string> {
  if (families) return families;
  families = new Map();
  const missing: string[] = [];
  for (const { id, family, file, bold } of FREE_FONT_LIST) {
    const fonts = [400, ...(bold ? [bold] : [])].map((fontWeight) => ({ src: path.join(FONT_DIR, `${file}-latin-${fontWeight}-normal.woff`), fontWeight }));
    if (fonts.every(({ src }) => fs.existsSync(src))) {
      Font.register({ family, fonts });
      families.set(id, family);
    } else {
      missing.push(id);
      families.set(id, FONT_FAMILY);
    }
  }
  if (missing.length) console.error(`[design] free_fonts_missing families=${missing.join(",")}`);
  return families;
}

const fontKey = ({ font, bold }: Pick<FreeText, "font" | "bold">) => `${font}:${bold}`;

export async function loadFreeFonts(design: FreeDesign): Promise<Fonts> {
  const fonts: Fonts = new Map();
  for (const el of design.pages.flatMap((page) => page.elements)) {
    if (el.type !== "text" || fonts.has(fontKey(el))) continue;
    const family = registeredFamilies().get(el.font) ?? FREE_FONTS.inter.family;
    const weight = freeFontWeight(el.font, el.bold);
    const descriptor = { fontFamily: family, fontWeight: weight };
    await Font.load(descriptor);
    const data = Font.getFont(descriptor).data as unknown as FontData;
    // La letra guarda las formas que ya dibujó: medir no la modifica.
    fonts.set(fontKey(el), { family, weight, data });
  }
  return fonts;
}

/** Lo que la letra no tiene: ⅓ sale como 1/3, y un símbolo sin dibujo no sale (en vez de un cuadradito). */
export function printable(text: string, font: Pick<FontData, "hasGlyphForCodePoint">): string {
  const has = (c: string) => c === "\n" || font.hasGlyphForCodePoint(c.codePointAt(0)!);
  return [...text]
    .map((c) => (has(c) ? c : [...c.normalize("NFKD").replace(/\u2044/g, "/")].filter(has).join("")))
    .join("");
}

export function freeTextLines(el: FreeText, { data }: Pick<LoadedFont, "data">) {
  const scale = el.size / data.unitsPerEm;
  const measure = (text: string) => {
    if (!text) return 0;
    const run = data.layout(text);
    return run.advanceWidth * scale + run.glyphs.length * el.letterSpacing;
  };
  return { measure, lines: layoutFreeText({ ...el, text: printable(el.text, data) }, measure) };
}

function Drawing({ paths, w, h, bleed = 0, opacity }: { paths: FreePath[]; w: number; h: number; bleed?: number; opacity: number }) {
  return (
    <Svg
      viewBox={`${-bleed} ${-bleed} ${w + 2 * bleed} ${h + 2 * bleed}`}
      style={{ position: "absolute", left: -bleed, top: -bleed, width: w + 2 * bleed, height: h + 2 * bleed }}
    >
      {paths.map((p, i) => {
        const alpha = (p.opacity ?? 1) * opacity;
        return (
          <Path
            key={i}
            d={p.d}
            fill={p.fill ?? "none"}
            stroke={p.stroke ?? "none"}
            strokeWidth={p.strokeWidth ?? 0}
            strokeDasharray={p.dash?.join(" ")}
            strokeLinejoin={"miter"}
            fillOpacity={alpha}
            strokeOpacity={alpha}
          />
        );
      })}
    </Svg>
  );
}

function TextElement({ el, font }: { el: FreeText; font: LoadedFont }) {
  const { measure, lines } = freeTextLines(el, font);
  const scale = el.size / font.data.unitsPerEm;
  const [ascent, descent] = [font.data.ascent * scale, -font.data.descent * scale];
  const leading = el.size * el.lineHeight;
  // Igual que el navegador: la letra va centrada en el alto del renglón.
  const inset = (leading - ascent - descent) / 2;
  const indent = FREE_LIST_INDENT[el.list] * el.size;
  const style = { position: "absolute", fontFamily: font.family, fontWeight: font.weight, fontSize: el.size, letterSpacing: el.letterSpacing, color: el.color, opacity: el.opacity } as const;
  return (
    <>
      {lines.map(({ segments, marker }, i) => {
        const top = i * leading + inset;
        const last = segments.at(-1);
        return (
          <View key={i}>
            {marker ? (
              <Text style={{ ...style, top, left: indent - FREE_LIST_GAP * el.size - measure(marker), width: indent * 4 }}>{marker}</Text>
            ) : null}
            {segments.map((s, k) => (
              <Text key={k} style={{ ...style, top, left: s.x, width: s.width + el.size * 2 }}>
                {s.text}
              </Text>
            ))}
            {el.underline && last ? (
              <View style={{ position: "absolute", top: top + ascent + el.size * 0.1, left: segments[0]!.x, width: last.x + last.width - segments[0]!.x, height: el.size * 0.06, backgroundColor: el.color, opacity: el.opacity }} />
            ) : null}
          </View>
        );
      })}
    </>
  );
}

function ElementContent({ el, fonts, assets }: { el: FreeElement; fonts: Fonts; assets: DesignAssets }) {
  switch (el.type) {
    case "text":
      return <TextElement el={el} font={fonts.get(fontKey(el))!} />;
    case "image":
      return (
        <View style={{ width: el.w, height: el.h, overflow: "hidden", borderRadius: Math.min(el.radius, el.w / 2, el.h / 2) }}>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf no tiene alt */}
          <Image src={pdfImageSrc(assets.get(el.assetId)!)!} style={{ width: el.w, height: el.h, objectFit: "cover", opacity: el.opacity, ...(el.flip ? { transform: "scale(-1, 1)" } : {}) }} />
        </View>
      );
    case "shape":
      return <Drawing paths={drawFreeShape(el)} w={el.w} h={el.h} opacity={el.opacity} />;
    case "line":
      return <Drawing paths={drawFreeLine(el)} w={el.w} h={el.h} opacity={el.opacity} />;
    case "paper":
      return <Drawing paths={drawFreePaper(el)} w={el.w} h={el.h} bleed={FREE_PAPER_BLEED} opacity={el.opacity} />;
  }
}

function FreePdfPage({ page, fonts, assets }: { page: FreePage; fonts: Fonts; assets: DesignAssets }) {
  const { width, height } = FREE_PAGE;
  const { color, texture, assetId } = page.background;
  const full = { position: "absolute", left: 0, top: 0, width, height } as const;
  return (
    // `wrap={false}`: lo que se sale de la hoja se corta en el borde, no pasa a otra.
    <Page size={[width, height]} wrap={false}>
      {/* No va absoluto: sin cortes, el alto de la hoja sale de lo que tiene adentro. */}
      <View style={{ width, height, backgroundColor: color }} />
      {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf no tiene alt */}
      {assetId ? <Image src={pdfImageSrc(assets.get(assetId)!)!} style={{ ...full, objectFit: "cover" }} /> : null}
      {texture !== "none" ? <Drawing paths={drawFreeTexture(texture, width, height)} w={width} h={height} opacity={1} /> : null}
      {page.elements.map((el) => (
        <View key={el.id} style={{ position: "absolute", left: el.x, top: el.y, width: el.w, height: el.h, ...(el.rotation ? { transform: `rotate(${el.rotation}deg)` } : {}) }}>
          <ElementContent el={el} fonts={fonts} assets={assets} />
        </View>
      ))}
    </Page>
  );
}

/** Lanza DesignRenderError si no se puede dibujar. */
export async function renderFreeDesignPdf(raw: unknown, title: string, assets: DesignAssets): Promise<Buffer> {
  const parsed = parseDesignContent(raw);
  if (!parsed.ok || !isFreeDesign(parsed.content)) throw new DesignRenderError("content_invalid");
  const design = parsed.content;
  assertAssets(collectContentAssetIds(design), assets);
  try {
    const fonts = await loadFreeFonts(design);
    return await renderToBuffer(
      <Document title={title}>
        {design.pages.map((page) => (
          <FreePdfPage key={page.id} page={page} fonts={fonts} assets={assets} />
        ))}
      </Document>,
    );
  } catch {
    throw new DesignRenderError("render_exception");
  }
}
