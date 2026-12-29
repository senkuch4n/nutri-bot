import { energySource, type Macros } from "@nutri-bot/core";

// Las barras de energía de una receta: qué parte de la energía de una porción aporta cada macro. Puro, para poder testearlo.

export type MacroName = "protein" | "carbs" | "fat";

/** Porcentaje de la energía que aporta cada macro, sin redondear. */
export function energyShares(macros: Macros): Record<MacroName, number> {
  const { shares } = energySource({ protein: macros.protein, carbs: macros.carbs, fat: macros.fat, alcohol: null });
  const of = (part: MacroName) => shares.find(({ key }) => key === part)?.percent ?? 0;
  return { protein: of("protein"), carbs: of("carbs"), fat: of("fat") };
}

/** El riel lleno es el 75 % de la energía: casi ninguna receta lo pasa, y las demás no quedan con el riel vacío. */
const FULL_TRACK = 75;
/** Lo más bajo que se dibuja, en % del riel: con menos energía que esto se ve una línea. */
const THINNEST = 5;

/**
 * Alto del relleno, en % del riel. La escala es fija y es la misma en todos lados (panel y estantes, publicadas, borradores y
 * archivadas): la misma parte de la energía se dibuja siempre igual, y ninguna receta cambia el alto de otra.
 */
export function barHeight(share: number): number {
  return share > 0 ? Math.min(100, Math.max(THINNEST, (share / FULL_TRACK) * 100)) : 0;
}
