// Tipografías del lienzo libre: las mismas .woff en la pantalla (free-fonts.css) y en el PDF (free-pdf.tsx).
import { FREE_FONT_IDS, type FreeFontId } from "@nutri-bot/core/document-design";

type FreeFont = {
  label: string;
  /** Nombre en el CSS y en el PDF. */
  family: string;
  /** Archivo en public/fonts: `<file>-latin-<peso>-normal.woff`. */
  file: string;
  /** null: tiene un solo peso. */
  bold: number | null;
  /** Para el CSS, mientras carga. */
  fallback: string;
};

export const FREE_FONTS: Record<FreeFontId, FreeFont> = {
  inter: { label: "Inter", family: "FreeInter", file: "inter", bold: 600, fallback: "sans-serif" },
  notoSans: { label: "Noto Sans", family: "FreeNotoSans", file: "noto-sans", bold: 700, fallback: "sans-serif" },
  poppins: { label: "Poppins", family: "FreePoppins", file: "poppins", bold: 700, fallback: "sans-serif" },
  montserrat: { label: "Montserrat", family: "FreeMontserrat", file: "montserrat", bold: 700, fallback: "sans-serif" },
  nunito: { label: "Nunito", family: "FreeNunito", file: "nunito", bold: 600, fallback: "sans-serif" },
  oswald: { label: "Oswald", family: "FreeOswald", file: "oswald", bold: 600, fallback: "sans-serif" },
  lora: { label: "Lora", family: "FreeLora", file: "lora", bold: 600, fallback: "serif" },
  merriweather: { label: "Merriweather", family: "FreeMerriweather", file: "merriweather", bold: 700, fallback: "serif" },
  playfair: { label: "Playfair", family: "FreePlayfair", file: "playfair-display", bold: 700, fallback: "serif" },
  dmSerif: { label: "DM Serif", family: "FreeDmSerif", file: "dm-serif-display", bold: null, fallback: "serif" },
  caveat: { label: "Caveat", family: "FreeCaveat", file: "caveat", bold: 700, fallback: "cursive" },
  pacifico: { label: "Pacifico", family: "FreePacifico", file: "pacifico", bold: null, fallback: "cursive" },
};

export const FREE_FONT_LIST = FREE_FONT_IDS.map((id) => ({ id, ...FREE_FONTS[id] }));

export const freeFontWeight = (id: FreeFontId, bold: boolean): number => (bold ? (FREE_FONTS[id].bold ?? 400) : 400);
export const freeFontCss = (id: FreeFontId): string => `${FREE_FONTS[id].family}, ${FREE_FONTS[id].fallback}`;
