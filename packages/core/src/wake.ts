/** Normaliza texto para comparar: sin acentos, en minúsculas, sin espacios extra. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Palabra clave que "despierta" al bot. Sin una de estas, el bot no responde
 * (para no reaccionar a los mensajes normales de los contactos de la profesional).
 */
export function isWakeWord(text: string): boolean {
  return /\b(menu|turno|turnos|reserva|reservar|agenda|agendar|cita)\b/.test(normalize(text));
}

/** Palabras para cerrar la conversación y dejar el bot en silencio otra vez. */
export function isExitWord(text: string): boolean {
  return /\b(salir|terminar|cancelar todo|chau|listo gracias|nada mas)\b/.test(normalize(text));
}

/** Normalización "de comando": sin acentos, sin signos ni emojis, espacios colapsados. */
function normalizeCommand(text: string): string {
  return normalize(text)
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

const EXIT_COMMANDS = new Set(["salir", "terminar", "cancelar todo", "chau", "listo gracias", "nada mas"]);

/**
 * Comando de salida "estricto": el mensaje ENTERO (normalizado, sin signos ni emojis, espacios
 * colapsados) es una de: "salir", "terminar", "cancelar todo", "chau", "listo gracias", "nada mas".
 * Se usa solo en AWAIT_INQUIRY, para que "¿puedo salir a correr?" no cierre la conversación.
 */
export function isExitCommand(text: string): boolean {
  return EXIT_COMMANDS.has(normalizeCommand(text));
}

/** Ídem para "menu"/"menú": el mensaje entero es "menu". "¿qué menú me conviene?" → false. */
export function isMenuCommand(text: string): boolean {
  return normalizeCommand(text) === "menu";
}

/** Ídem para "portal", lo que el portal le dice al paciente que escriba para pedir un link nuevo
 *  (PORTAL_TEXT). No es una palabra clave: no abre el menú. "el portal no me anda" → false. */
export function isPortalCommand(text: string): boolean {
  return normalizeCommand(text) === "portal";
}

/**
 * HU-012. Si el mensaje ENTERO es un dígito de 0 a `max` (admite el keycap: "5️⃣"), devuelve ese
 * dígito ("0"…"9"); si no, null. " 1 " → "1"; "1." → null; "15" → null; "5️⃣" → "5".
 * Normalización: trim y quitar U+FE0F y U+20E3.
 */
export function menuDigit(text: string, max: number): string | null {
  const t = text.replace(/[️⃣]/g, "").trim();
  if (!/^\d$/.test(t)) return null;
  return Number(t) <= max ? t : null;
}

const LATE_YES = new Set(["si", "dale", "ok", "okay", "confirmo", "listo", "obvio", "claro", "si voy", "si confirmo", "si claro", "voy"]);
const LATE_NO = new Set(["no", "no puedo", "no voy", "mejor no", "no voy a poder", "no podre"]);

/**
 * Respuesta TARDÍA al pedido de confirmación de asistencia (pasada la sesión de 20 min): cuenta
 * solo si el mensaje ENTERO (normalizado, sin signos ni emojis) es un sí o un no claro. Así un
 * mensaje común a la profesional como "no sé si llego" o "no, gracias" no cancela el turno.
 */
export function lateAttendanceAnswer(text: string): "yes" | "no" | null {
  const t = normalizeCommand(text);
  if (LATE_YES.has(t)) return "yes";
  if (LATE_NO.has(t)) return "no";
  return null;
}
