// Renglones de un texto del lienzo libre. En la pantalla los corta el navegador; el PDF usa esto, que corta igual (cada
// renglón se llena hasta donde entra). react-pdf solo corta de otra manera: reparte las palabras y el texto quedaría distinto.
import type { FreeText } from "./contract";

/** Sangría de una lista, en veces el tamaño de la letra. El marcador va en ese espacio. */
export const FREE_LIST_INDENT = { none: 0, bullet: 1.15, number: 1.75 } as const;
/** Aire entre el número y el texto, en veces el tamaño. */
export const FREE_LIST_GAP = 0.4;

export type FreeTextSegment = { text: string; x: number; width: number };
export type FreeTextLine = { segments: FreeTextSegment[]; marker: string | null };

/** Marcador de cada párrafo: los renglones vacíos no llevan ni cuentan. */
export function freeMarkers(paragraphs: readonly string[], list: FreeText["list"]): (string | null)[] {
  let count = 0;
  return paragraphs.map((p) => (list === "none" || p.trim() === "" ? null : list === "bullet" ? "•" : `${++count}.`));
}

/** Dónde se puede cortar: después de un espacio, y después de un guion entre letras. */
function pieces(paragraph: string): string[] {
  return paragraph.match(/[^ ]*? +|[^ ]*?\p{L}[-–—](?=\p{L})|[^ ]+$/gu) ?? [];
}

export function layoutFreeText(el: Pick<FreeText, "text" | "size" | "list" | "align" | "w">, measure: (text: string) => number): FreeTextLine[] {
  const indent = FREE_LIST_INDENT[el.list] * el.size;
  const room = Math.max(1, el.w - indent);
  const paragraphs = el.text.split("\n");
  const markers = freeMarkers(paragraphs, el.list);
  const lines: FreeTextLine[] = [];
  // Un pelo de tolerancia: la pantalla y el PDF redondean distinto.
  const fits = (text: string) => measure(text.trimEnd()) <= room + 0.05;

  paragraphs.forEach((paragraph, p) => {
    const cut: string[] = [];
    let line = "";
    for (let piece of pieces(paragraph)) {
      if (line === "" || fits(line + piece)) {
        if (line !== "" || fits(piece)) {
          line += piece;
          continue;
        }
      } else {
        cut.push(line);
        line = "";
        if (fits(piece)) {
          line = piece;
          continue;
        }
      }
      // Una palabra más ancha que la caja se corta donde llega.
      let rest = [...piece];
      while (rest.length && !fits(rest.join(""))) {
        let k = 1;
        while (k < rest.length && fits(rest.slice(0, k + 1).join(""))) k++;
        cut.push(rest.slice(0, k).join(""));
        rest = rest.slice(k);
      }
      piece = rest.join("");
      line = piece;
    }
    cut.push(line);
    cut.forEach((text, i) => lines.push({ marker: i === 0 ? markers[p]! : null, segments: place(text, i < cut.length - 1) }));
  });
  return lines;

  function place(raw: string, wrapped: boolean): FreeTextSegment[] {
    const text = raw.trimEnd();
    if (text.trim() === "") return [];
    const lead = text.length - text.trimStart().length;
    const start = lead ? measure(" ".repeat(lead)) : 0;
    const body = text.trimStart();
    const width = measure(body);
    if (el.align === "justify" && wrapped && body.includes(" ")) {
      const words = body.split(" ");
      const extra = (room - start - width) / (words.length - 1);
      const space = measure(" ");
      let x = indent + start;
      const out: FreeTextSegment[] = [];
      for (const word of words) {
        const w = word ? measure(word) : 0;
        if (word) out.push({ text: word, x, width: w });
        x += w + space + extra;
      }
      return out;
    }
    const free = room - start - width;
    return [{ text: body, x: indent + start + (el.align === "center" ? free / 2 : el.align === "right" ? free : 0), width }];
  }
}

/** Lo que traen las letras del lienzo además del alfabeto latino básico. */
const PRINTABLE = /[\n\u0020-\u007E\u00A0-\u00FF\u0152\u0153\u2013\u2014\u2018-\u201A\u201C-\u201E\u2022\u2026\u20AC\u2122]/;
const REPLACED: Record<string, string> = { "≤": "<=", "≥": ">=", "→": "->", "−": "-", "‑": "-", "●": "•", "▪": "•", "✓": "-", "✔": "-" };

/** Deja el texto como va a salir: ⅓ pasa a 1/3 y los emojis se van, así la pantalla nunca muestra algo que el PDF no tiene. */
export function cleanFreeText(text: string): string {
  const plain = text.normalize("NFC").replace(/\r\n?|\u2028|\u2029/g, "\n").replace(/[\t\u2000-\u200A\u202F]/g, " ");
  return [...plain]
    .map((c) => (PRINTABLE.test(c) ? c : (REPLACED[c] ?? [...c.normalize("NFKD").replace(/\u2044/g, "/")].filter((x) => PRINTABLE.test(x)).join(""))))
    .join("");
}
