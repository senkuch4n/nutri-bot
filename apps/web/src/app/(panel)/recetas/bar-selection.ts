import type { MacroName } from "./energy-bars";

// Recorrer las tres barras del panel con el puntero, el dedo o las flechas. Puro, para poder testearlo.

export const BARS: readonly MacroName[] = ["protein", "carbs", "fat"];

export const BAR_NAMES: Record<MacroName, { full: string; short: string }> = {
  protein: { full: "Proteínas", short: "Proteínas" },
  carbs: { full: "Carbohidratos", short: "Carbos" },
  fat: { full: "Grasas", short: "Grasas" },
};

const grams = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

/** La barra que queda a `x` px del borde. Las separaciones son de la barra más cercana: al cruzarlas no se suelta ninguna. */
export function barAt(x: number, width: number): MacroName | null {
  if (width <= 0) return null;
  return BARS[Math.min(2, Math.max(0, Math.floor((x / width) * 3)))]!;
}

/** Con las flechas, Inicio y Fin. null si la tecla no es para las barras. */
export function stepBar(now: MacroName | null, pressed: string): MacroName | null {
  if (pressed === "Home") return "protein";
  if (pressed === "End") return "fat";
  const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[pressed];
  if (!step) return null;
  return now === null ? "protein" : BARS[Math.min(2, Math.max(0, BARS.indexOf(now) + step))]!;
}

/** Lo mismo que se ve al recorrerlas, para quien no las ve. */
export function shareText(part: MacroName, gramsOf: number, share: number): string {
  return `${BAR_NAMES[part].full}: ${grams.format(gramsOf)} g, ${Math.round(share)} % de la energía`;
}
