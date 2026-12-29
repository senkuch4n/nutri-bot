// Temas de color del panel. Un tema es solo un puñado de números: los colores los arma globals.css a partir de
// `--brand-hue` y compañía. Puro, sin "use client": lo usan el servidor (primer render) y Ajustes → Apariencia.

export interface PanelTheme {
  id: string;
  label: string;
  /** Tono de oklch, en grados. */
  hue: number;
  /** Claridad del acento (0 a 1). */
  lightness: number;
  /** Intensidad de los tonos oscuros (acento, barras) y de los claros (nube, fondos). 1 = la del verde Numa. */
  chroma: number;
  glow: number;
  /** Cuánto se abren los tonos de los avatares y de la esfera: 1 llega al amarillo y al azul; menos, se quedan cerca del tema. */
  spread: number;
}

export const PANEL_THEMES = [
  { id: "numa", label: "Numa", hue: 158, lightness: 0.48, chroma: 1, glow: 1, spread: 1 },
  { id: "celeste", label: "Celeste", hue: 232, lightness: 0.5, chroma: 0.92, glow: 1, spread: 0.45 },
  { id: "azul", label: "Azul", hue: 262, lightness: 0.48, chroma: 1.75, glow: 1.15, spread: 0.45 },
  { id: "violeta", label: "Violeta", hue: 295, lightness: 0.48, chroma: 1.75, glow: 1.2, spread: 0.45 },
  { id: "orquidea", label: "Orquídea", hue: 325, lightness: 0.5, chroma: 1.8, glow: 1.25, spread: 0.45 },
  { id: "rosa", label: "Rosa", hue: 358, lightness: 0.52, chroma: 1.65, glow: 1.1, spread: 0.45 },
  { id: "naranja", label: "Naranja", hue: 48, lightness: 0.53, chroma: 1.18, glow: 1.1, spread: 0.45 },
  { id: "grafito", label: "Grafito", hue: 270, lightness: 0.4, chroma: 0.14, glow: 0.16, spread: 0.45 },
] as const satisfies readonly PanelTheme[];

export type PanelThemeId = (typeof PANEL_THEMES)[number]["id"];

export const DEFAULT_PANEL_THEME: PanelThemeId = "numa";

/** Cookie con el tema elegido en este navegador. */
export const PANEL_THEME_COOKIE = "nb-tema";

/** Lo que dice la cookie, o el tema por defecto si no hay nada o ya no existe. */
export function parsePanelTheme(value: string | null | undefined): PanelThemeId {
  return PANEL_THEMES.find((t) => t.id === value)?.id ?? DEFAULT_PANEL_THEME;
}

/** El tema guardado, leído de `document.cookie`. */
export function panelThemeFromCookies(cookies: string): PanelThemeId {
  const entry = cookies.split("; ").find((c) => c.startsWith(`${PANEL_THEME_COOKIE}=`));
  return parsePanelTheme(entry?.slice(PANEL_THEME_COOKIE.length + 1));
}

export function panelThemeVars(id: PanelThemeId): Record<`--${string}`, string> {
  const theme = PANEL_THEMES.find((t) => t.id === id) ?? PANEL_THEMES[0];
  return {
    "--brand-hue": String(theme.hue),
    "--brand-l": String(theme.lightness),
    "--brand-chroma": String(theme.chroma),
    "--brand-glow": String(theme.glow),
    "--brand-spread": String(theme.spread),
    "--brand-mark": theme.id === DEFAULT_PANEL_THEME ? "0" : "1",
  };
}

/** Regla para `<html>`: así el tema llega también a los modales, que se dibujan fuera del panel. El verde Numa ya es
 *  el valor de globals.css y no necesita regla. */
export function panelThemeCss(id: PanelThemeId): string {
  if (id === DEFAULT_PANEL_THEME) return "";
  const vars = Object.entries(panelThemeVars(id)).map(([name, value]) => `${name}:${value}`);
  return `html:root{${vars.join(";")}}`;
}
