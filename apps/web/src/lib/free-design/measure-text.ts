// Ancho de un texto en la pantalla, con las letras del lienzo: para armar algo a medida antes de dibujarlo.
import type { FreeFontId } from "@nutri-bot/core/document-design";
import { FREE_FONTS, freeFontWeight } from "./fonts";

export async function screenMeasure(font: FreeFontId): Promise<(text: string, size: number, bold: boolean) => number> {
  const css = (size: number, bold: boolean) => `${freeFontWeight(font, bold)} ${size}px ${FREE_FONTS[font].family}, ${FREE_FONTS[font].fallback}`;
  // Si no llega, se mide con la de reemplazo: la ficha entra igual.
  await Promise.all([false, true].map((bold) => document.fonts.load(css(16, bold)))).catch(() => undefined);
  const ctx = document.createElement("canvas").getContext("2d")!;
  return (text, size, bold) => {
    ctx.font = css(size, bold);
    return ctx.measureText(text).width;
  };
}
