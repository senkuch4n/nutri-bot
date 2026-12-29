// Una hoja del lienzo libre en HTML, a 1 pt = 1 px: quien la muestra la agranda o la achica entera, así los renglones se
// cortan igual con cualquier zoom. La usan el editor, la galería y las miniaturas. El PDF es lib/free-design/free-pdf.tsx.
import { memo, type CSSProperties } from "react";
import {
  FREE_LIST_GAP,
  FREE_LIST_INDENT,
  FREE_PAGE,
  drawFreeLine,
  drawFreePaper,
  drawFreeShape,
  drawFreeTexture,
  freeMarkers,
  type FreeBackground,
  type FreeElement,
  type FreePage,
  type FreePath,
  type FreeText,
} from "@nutri-bot/core/document-design";
import { freeFontCss, freeFontWeight } from "@/lib/free-design/fonts";
import "./free-fonts.css";

export type AssetSrc = (assetId: string) => string;
export const panelAssetSrc: AssetSrc = (id) => `/api/disenos/imagenes/${id}`;

export function FreeDrawing({ paths, w, h, opacity = 1 }: { paths: FreePath[]; w: number; h: number; opacity?: number }) {
  return (
    <svg aria-hidden viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }}>
      {paths.map((p, i) => (
        <path
          key={i}
          d={p.d}
          fill={p.fill ?? "none"}
          stroke={p.stroke}
          strokeWidth={p.strokeWidth}
          strokeDasharray={p.dash?.join(" ")}
          fillOpacity={(p.opacity ?? 1) * opacity}
          strokeOpacity={(p.opacity ?? 1) * opacity}
        />
      ))}
    </svg>
  );
}

export function freeTextStyle(el: FreeText): CSSProperties {
  return {
    width: el.w,
    fontFamily: freeFontCss(el.font),
    fontWeight: freeFontWeight(el.font, el.bold),
    fontSize: el.size,
    lineHeight: `${el.size * el.lineHeight}px`,
    letterSpacing: el.letterSpacing,
    color: el.color,
    textAlign: el.align,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    fontSynthesis: "none",
    textRendering: "geometricPrecision",
    fontFeatureSettings: "normal",
    opacity: el.opacity,
    ...(el.underline ? { textDecoration: "underline", textDecorationThickness: "0.06em", textUnderlineOffset: "0.1em", textDecorationSkipInk: "none" } : {}),
  };
}

/** `hidden`: solo ocupa el lugar y muestra los puntos o los números, mientras se escribe encima. */
export function FreeTextView({ el, hidden }: { el: FreeText; hidden?: boolean }) {
  const paragraphs = el.text.split("\n");
  const markers = freeMarkers(paragraphs, el.list);
  const indent = FREE_LIST_INDENT[el.list] * el.size;
  return (
    <div style={{ ...freeTextStyle(el), ...(hidden ? { textDecoration: "none" } : {}) }}>
      {paragraphs.map((text, i) => (
        <div key={i} style={{ position: "relative", paddingLeft: indent }}>
          {markers[i] ? (
            <span style={{ position: "absolute", left: 0, width: indent - FREE_LIST_GAP * el.size, textAlign: "right", whiteSpace: "nowrap", direction: "ltr" }}>
              <span style={{ float: "right" }}>{markers[i]}</span>
            </span>
          ) : null}
          <span style={hidden ? { visibility: "hidden" } : undefined}>{text || "\u200b"}</span>
        </div>
      ))}
    </div>
  );
}

export const FreeElementContent = memo(function FreeElementContent({ el, src }: { el: FreeElement; src: AssetSrc }) {
  switch (el.type) {
    case "text":
      return <FreeTextView el={el} />;
    case "image":
      return (
        <div style={{ width: "100%", height: "100%", overflow: "hidden", borderRadius: el.radius }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel */}
          <img src={src(el.assetId)} alt="" draggable={false} style={{ display: "block", width: "100%", height: "100%", maxWidth: "none", objectFit: "cover", opacity: el.opacity, transform: el.flip ? "scaleX(-1)" : undefined }} />
        </div>
      );
    case "shape":
      return <FreeDrawing paths={drawFreeShape(el)} w={el.w} h={el.h} opacity={el.opacity} />;
    case "line":
      return <FreeDrawing paths={drawFreeLine(el)} w={el.w} h={el.h} opacity={el.opacity} />;
    case "paper":
      return <FreeDrawing paths={drawFreePaper(el)} w={el.w} h={el.h} opacity={el.opacity} />;
  }
});

export const FreeBackgroundView = memo(function FreeBackgroundView({ background, src }: { background: FreeBackground; src: AssetSrc }) {
  const { width, height } = FREE_PAGE;
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, backgroundColor: background.color }}>
      {background.assetId ? (
        // eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel
        <img src={src(background.assetId)} alt="" draggable={false} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", maxWidth: "none", objectFit: "cover" }} />
      ) : null}
      {background.texture !== "none" ? <FreeDrawing paths={drawFreeTexture(background.texture, width, height)} w={width} h={height} /> : null}
    </div>
  );
});

export const freeBoxStyle = (el: Pick<FreeElement, "x" | "y" | "w" | "h" | "rotation">): CSSProperties => ({
  position: "absolute",
  left: el.x,
  top: el.y,
  width: el.w,
  height: el.h,
  transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
});

/** La hoja quieta, para mirar. */
export function FreeStaticPage({ page, src = panelAssetSrc }: { page: FreePage; src?: AssetSrc }) {
  return (
    <div style={{ position: "relative", width: FREE_PAGE.width, height: FREE_PAGE.height, overflow: "hidden" }}>
      <FreeBackgroundView background={page.background} src={src} />
      {page.elements.map((el) => (
        <div key={el.id} style={freeBoxStyle(el)}>
          <FreeElementContent el={el} src={src} />
        </div>
      ))}
    </div>
  );
}
