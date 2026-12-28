import { formatMeasureQty, measureAmountText, pluralizeMeasureName, resolvedMeasurePlural, singularizeMeasureName } from "./household-measures";

// Un alimento dicho como se lo dice al cocinar: el nombre de la tabla y la medida casera. No cambia nada de lo guardado.

export interface FoodReading {
  /** Lo que es: "Pechuga de pollo". */
  main: string;
  /** Lo que lo califica: "sin piel, crudo". */
  rest: string;
}

/** Partes que se dicen junto con el alimento: "Pollo, pechuga" es "Pechuga de pollo". */
const PART = /^(pechuga|muslo|pata|menudos|lomito|clara|yema|pencas|puré|porotos|croquetas)(?=\s|$)/i;
/** "PROMEDIO" cuenta cómo se midió, no qué es. */
const AVERAGE = /^PROMEDIO\b\s*/;

const lower = (s: string) => s.charAt(0).toLocaleLowerCase("es") + s.slice(1);
const upper = (s: string) => s.charAt(0).toLocaleUpperCase("es") + s.slice(1);

/** Corta en `mark` solo afuera de los paréntesis: lo de adentro es una sola aclaración. La coma de "1,5" tampoco separa. */
function splitOutside(text: string, mark: "," | " / "): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "(") depth += 1;
    else if (text[i] === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && text.startsWith(mark, i) && !(mark === "," && /\d,\d/.test(text.slice(i - 1, i + 2)))) {
      parts.push(text.slice(from, i));
      from = i + mark.length;
    }
  }
  return [...parts, text.slice(from)];
}

/** Dónde abre el paréntesis con el que termina. -1 si no termina con uno, o si está a medias. */
function closingAside(text: string): number {
  if (!text.endsWith(")")) return -1;
  let depth = 0;
  for (let i = text.length - 1; i >= 0; i--) {
    if (text[i] === ")") depth += 1;
    else if (text[i] === "(" && --depth === 0) return i;
  }
  return -1;
}

/** Las partes del nombre, en el orden en que se dicen. */
function sayName(name: string): { parts: string[]; reordered: boolean } {
  const parts = splitOutside(name.replace(/\s+/g, " "), ",")
    .map((part) => part.trim().replace(AVERAGE, ""))
    .map((part) => (closingAside(part) === 0 ? part.slice(1, -1).trim() : part))
    .filter(Boolean);
  const [first = "", next, ...after] = parts;
  if (!next) return { parts, reordered: false };
  if (lower(next).endsWith(` de ${lower(first)}`)) return { parts: [upper(next), ...after], reordered: true };
  const part = PART.exec(next)?.[0];
  if (!part) return { parts, reordered: false };
  return { parts: [`${upper(part)} de ${lower(first)}`, next.slice(part.length).trim(), ...after].filter(Boolean), reordered: true };
}

export function readFoodName(name: string): FoodReading {
  const [first = "", ...rest] = sayName(name).parts;
  const [main = "", ...others] = splitOutside(first, " / ");
  if (others.length > 0) rest.unshift(`o ${others.join(" / ")}`);
  const at = closingAside(main);
  if (at <= 0) return { main, rest: rest.join(", ") };
  return { main: main.slice(0, at).trim(), rest: [main.slice(at + 1, -1).trim(), ...rest].join(", ") };
}

/**
 * El nombre para guardar en la receta cuando se lo dice en otro orden que en la tabla, entero: "Pechuga de pollo, sin piel, crudo".
 * null si va en el mismo orden: ahí vale el del alimento.
 */
export function foodLabel(name: string): string | null {
  const { parts, reordered } = sayName(name);
  return reordered ? parts.join(", ") : null;
}

/** Cuánto se puede alejar una medida de los gramos y seguir siendo cierta. */
const CLOSE = 0.08;
const MOST = 20;

/** La cantidad en cuartos, si queda cerca. `off` es la diferencia. */
function inQuarters(qty: number, most = Infinity): { qty: number; off: number } | null {
  const near = Math.round(qty * 4) / 4;
  const off = Math.abs(near - qty) / qty;
  return near >= 0.25 && near <= most && off <= CLOSE ? { qty: near, off } : null;
}

/** "2½ tazas" para 500 g, con las medidas cargadas del alimento. Si ninguna coincide, null. */
export function householdForGrams(grams: number | null, measures: readonly { name: string; plural: string | null; grams: number }[]): string | null {
  if (grams === null || !(grams > 0)) return null;
  const fits = measures.flatMap((m) => {
    const near = m.grams > 0 ? inQuarters(grams / m.grams, MOST) : null;
    return near ? [{ ...near, m }] : [];
  });
  // Entre dos que coinciden casi igual, la que se cuenta con menos: 1½ tazas y no 20 cucharadas.
  const best = fits.sort((a, b) => Math.round((a.off - b.off) * 50) || a.qty - b.qty)[0];
  return best ? measureAmountText(best.qty, { name: best.m.name, plural: resolvedMeasurePlural(best.m) }) : null;
}

const upTo1 = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });
const FRACTIONS: Record<string, number> = { "¼": 1 / 4, "½": 1 / 2, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 1 / 8 };
/** "1 1/2", "1/2", "2 ½", "2½", "½", "2,5" o "2", y lo que se cuenta. */
const AMOUNT = /^(?:(?:(\d+) )?(\d+)\/(\d+)|(\d+(?:[.,]\d+)?)? ?([¼½¾⅓⅔⅛])?) ?(?=[^\d\s])(.+)$/;
/** Otra cantidad, una lista o una aclaración: no se sabe qué parte cambia. */
const UNCLEAR = /[\d¼½¾⅓⅔⅛()[\],;:/+-]|(?:^|\s)(?:y|e|o|u)(?:\s|$)/i;
/** Lo que se cuenta, con a lo sumo un adjetivo, y de qué es: "cucharada sopera", "lata de atún". */
const COUNTED = /^\p{L}{3,}(?: \p{L}{4,})?(?: (?:de|del|con|sin|al|para) .+)?$/u;
/** No tienen plural. */
const METRIC = /^(?:g|gr|kg|mg|ml|cc|cm3|l|lt)\.?$/i;

/**
 * La medida casera escrita en una receta, para `factor` veces la receta: "2 ½ tazas" por 2 es "5 tazas". null si no empieza con una
 * cantidad, o si no se la puede decir con verdad en cuartos y bien escrita.
 */
export function scaleHousehold(text: string, factor: number): string | null {
  if (Math.abs(factor - 1) < 1e-6) return text || null;
  const m = AMOUNT.exec(text.trim().replace(/\s+/g, " "));
  if (!m) return null;
  const [, whole, over, under, plain, sign, unit = ""] = m;
  const qty = under ? Number(whole ?? 0) + Number(over) / Number(under) : Number((plain ?? "0").replace(",", ".")) + (sign ? FRACTIONS[sign]! : 0);
  if (!Number.isFinite(qty) || !(qty > 0) || !(factor > 0) || UNCLEAR.test(unit)) return null;
  // Lo que se pesa o se mide en mililitros no va en cuartos.
  if (METRIC.test(unit)) return `${upTo1.format(qty * factor)} ${unit}`;
  const scaled = qty * factor;
  // De diez en adelante, enteros.
  const near = scaled >= 10 ? { qty: Math.round(scaled) } : inQuarters(scaled);
  if (!near) return null;
  const said = near.qty > 1 ? inPlural(unit, qty > 1) : qty > 1 ? inSingular(unit) : unit;
  return said && `${formatMeasureQty(near.qty)} ${said}`;
}

/** `loose`: ya había más de una, así que lo que no se sabe pluralizar queda como está. */
function inPlural(unit: string, loose: boolean): string | null {
  if (!COUNTED.test(unit)) return loose ? unit : null;
  return pluralizeMeasureName(singularizeMeasureName(unit)) === unit ? unit : pluralizeMeasureName(unit);
}

/** "chiles" puede ser de "chile" o de "chil": con las que no son claras, mejor no decirlo. */
const EITHER = /[aeiouáéíóú][dlnrj]es(?=\s|$)/i;
const KNOWN = /(?:dades|ones|panes|ales)(?=\s|$)/i;
function inSingular(unit: string): string | null {
  const [counted = ""] = unit.split(/ (?=(?:de|del|con|sin|al|para) )/);
  if (!COUNTED.test(unit) || counted.split(" ").some((word) => EITHER.test(word) && !KNOWN.test(word))) return null;
  // "grandes" y "sobres" vienen de "grande" y "sobre": ninguna palabra termina en dos consonantes.
  const single = singularizeMeasureName(counted).replace(/([^\Waeiouáéíóú]{2})(?=\s|$)/gi, "$1e");
  return single + unit.slice(counted.length);
}
