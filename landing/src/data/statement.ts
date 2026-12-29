/** Un tramo de una frase. El acento es verde vivo: solo donde carga con el sentido. */
export interface Segment {
  text: string;
  accent?: boolean;
  /** Utilidades de corte de línea. */
  class?: string;
}

export type Phrase = string | Segment[];

export const segmentsOf = (phrase: Phrase): Segment[] => (typeof phrase === "string" ? [{ text: phrase }] : phrase);

export const plainText = (phrase: Phrase): string => segmentsOf(phrase).map(({ text }) => text).join(" ");

/** Ancho aproximado de cada letra en Inter seminegrita, relativo a una "n". Alcanza para que no se note el empalme. */
const WIDTHS: Record<string, number> = { m: 1.5, w: 1.35, M: 1.5, i: 0.45, l: 0.45, j: 0.45, í: 0.45, ".": 0.45, ",": 0.45, t: 0.62, f: 0.62, r: 0.66, "\u00a0": 0.4, " ": 0.4 };
const EM_PER_N = 0.52;
const widthOf = (text: string) => [...text].reduce((sum, letter) => sum + (WIDTHS[letter] ?? 1), 0) * EM_PER_N;

/** Lo que mide una frase y dónde empieza cada palabra, en em: para que una sola luz las cruce a todas. */
export function accentLayout(words: string[]): { width: number; starts: number[] } {
  const starts: number[] = [];
  let at = 0;
  for (const word of words) {
    starts.push(at);
    at += widthOf(word) + widthOf(" ");
  }
  return { width: Math.max(0, at - widthOf(" ")), starts };
}
