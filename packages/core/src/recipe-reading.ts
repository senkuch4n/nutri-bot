/** Lectura de una receta en el panel: los pasos y las cantidades para otras porciones. */

/** Un paso por renglón, sin la numeración que ya traiga escrita. */
export function recipeSteps(preparation: string | null): string[] {
  return (preparation ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(\d{1,2}\s*[.)-]+|[-•*])\s+/, ""))
    .filter((line) => line !== "");
}

const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const upTo2 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });

/**
 * Cantidad de un ingrediente para `factor` veces la receta. La medida casera es texto libre y no se puede multiplicar:
 * fuera de la receta original quedan los gramos, o la medida con su factor si no hay gramos.
 */
export function scaledIngredientAmount(
  i: { household: string | null; grams: number | null; noQuantity: boolean },
  factor: number,
): string {
  if (i.noQuantity) return "a gusto";
  const household = i.household?.trim() ?? "";
  const original = Math.abs(factor - 1) < 1e-6;
  const grams = i.grams !== null && i.grams > 0 ? `${upTo1.format(i.grams * factor)} g` : "";
  if (original) return [household, grams].filter(Boolean).join(" · ");
  return grams || (household ? `${household} × ${upTo2.format(factor)}` : "");
}

/** Entre cuántas porciones se puede elegir. Lo que rinde la receta siempre está: a las cantidades originales se puede volver. */
export function portionLimits(yieldPortions: number | null): { min: number; max: number } {
  return { min: Math.min(1, yieldPortions ?? 1), max: Math.max(100, yieldPortions ?? 1) };
}

/** Una porción más o una menos, dentro de los límites. Si el paso cruza lo que rinde la receta (2,5), se detiene ahí. */
export function stepYieldPortions(portions: number, direction: 1 | -1, yieldPortions: number | null): number {
  const { min, max } = portionLimits(yieldPortions);
  const next = Math.min(max, Math.max(min, portions + direction));
  const crossed = yieldPortions !== null && (yieldPortions - portions) * (yieldPortions - next) < 0;
  return crossed ? yieldPortions : next;
}

/**
 * Cuánto es una porción: "5 albóndigas por porción". Si la medida ya está dicha en porciones ("2 porciones", "½ porción"),
 * repetirlo no agrega nada: vale la aclaración entre paréntesis cuando es una cantidad ("1 porción (1/6 de tarta)") y, si no,
 * el texto como está.
 */
export function portionSizeText(household: string | null): string | null {
  const text = household?.trim();
  if (!text) return null;
  if (!/^[\d\s.,/½¼¾⅓⅔⅛]*porci([oó]n|ones)(?![a-záéíóúñ])/i.test(text)) return `${text} por porción`;
  const detail = /^(?:1\s+)?porci[oó]n\s*\(([^()]+)\)$/i.exec(text)?.[1]?.trim();
  return detail && /^[\d½¼¾⅓⅔⅛]/.test(detail) && !/porci[oó]n/i.test(detail) ? `${detail} por porción` : text;
}
