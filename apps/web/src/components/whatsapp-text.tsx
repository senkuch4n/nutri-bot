const BOLD = /(\*[^*\n]+\*)/;

/** Las negritas de WhatsApp (*así*), como las ve el paciente. */
export function WhatsAppText({ text }: { text: string }) {
  return text
    .split(BOLD)
    .map((part, i) => (i % 2 === 1 ? <strong key={i} className="font-semibold">{part.slice(1, -1)}</strong> : part));
}

/** El mismo texto en una línea, sin los asteriscos de las negritas. */
export function plainWhatsAppText(text: string): string {
  return text
    .split(BOLD)
    .map((part, i) => (i % 2 === 1 ? part.slice(1, -1) : part))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
