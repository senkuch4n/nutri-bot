/** Los temas de color del panel (Ajustes, Apariencia), con los mismos números. Acá tiñen toda la página. */
export interface Theme {
  id: string;
  label: string;
  /** Tono de oklch, en grados. */
  hue: number;
  /** Claridad del acento. */
  tone: number;
  /** Intensidad de los tonos oscuros y de los claros. 1 es la del verde Numa. */
  chroma: number;
  glow: number;
  /** Cuánto se abren los tonos vecinos en avatares, acentos y esfera. */
  spread: number;
}

export const themes = [
  { id: "numa", label: "Numa", hue: 158, tone: 0.48, chroma: 1, glow: 1, spread: 1 },
  { id: "celeste", label: "Celeste", hue: 232, tone: 0.5, chroma: 0.92, glow: 1, spread: 0.45 },
  { id: "azul", label: "Azul", hue: 262, tone: 0.48, chroma: 1.75, glow: 1.15, spread: 0.45 },
  { id: "violeta", label: "Violeta", hue: 295, tone: 0.48, chroma: 1.75, glow: 1.2, spread: 0.45 },
  { id: "orquidea", label: "Orquídea", hue: 325, tone: 0.5, chroma: 1.8, glow: 1.25, spread: 0.45 },
  { id: "rosa", label: "Rosa", hue: 358, tone: 0.52, chroma: 1.65, glow: 1.1, spread: 0.45 },
  { id: "naranja", label: "Naranja", hue: 48, tone: 0.53, chroma: 1.18, glow: 1.1, spread: 0.45 },
  { id: "grafito", label: "Grafito", hue: 270, tone: 0.4, chroma: 0.14, glow: 0.16, spread: 0.45 },
] as const satisfies readonly Theme[];

export type ThemeId = (typeof themes)[number]["id"];

export const DEFAULT_THEME: ThemeId = "numa";

export const themeById = (id: ThemeId): Theme => themes.find((theme) => theme.id === id)!;

/** Las variables de styles/global.css. El logo se tiñe solo cuando el tema no es el suyo. */
export const themeVars = ({ id, hue, tone, chroma, glow, spread }: Theme): Record<string, string> => ({
  "--hue": `${hue}`,
  "--tone": `${tone}`,
  "--chroma": `${chroma}`,
  "--glow": `${glow}`,
  "--spread": `${spread}`,
  "--mark-tint": id === DEFAULT_THEME ? "0" : "1",
});

/** Los colores que recorre el scroll en su escena: sale del verde y vuelve al verde. */
const TOUR: readonly ThemeId[] = ["numa", "azul", "violeta", "rosa", "naranja", "grafito", "numa"];

/** El tema que toca con `held` (0..1) dentro de la escena. Antes y después, el de Numa. */
export const themeOnTour = (held: number): ThemeId => TOUR[Math.min(TOUR.length - 1, Math.max(0, Math.floor(held * TOUR.length)))]!;
