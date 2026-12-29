export interface AssistantTextBlock {
  /** "•" o "1." si es un ítem de lista; null si es un párrafo. */
  marker: string | null;
  parts: { text: string; bold: boolean }[];
}

/** Texto de la IA en bloques. Entiende lo que suele mandar (párrafos, listas, **negrita** y títulos); el resto, tal cual. */
export function parseAssistantText(text: string): AssistantTextBlock[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const item = /^(?:([-*•])|(\d+)[.)])\s+(.+)$/.exec(line);
      const heading = item ? null : /^#{1,6}\s+(.+)$/.exec(line);
      if (heading) return { marker: null, parts: [{ text: heading[1]!.replaceAll("**", ""), bold: true }] };
      const body = item ? item[3]! : line;
      return {
        marker: item ? (item[1] ? "•" : `${item[2]}.`) : null,
        parts: body
          .split(/(\*\*[^*]+\*\*)/)
          .filter((part) => part !== "")
          .map((part) => {
            const bold = /^\*\*[^*]+\*\*$/.test(part);
            return { text: bold ? part.slice(2, -2) : part, bold };
          }),
      };
    });
}
