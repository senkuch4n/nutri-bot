// Las luces de «La luz»: qué tono y qué dibujo tiene cada estante. Puro: lo usan la superficie (foods-light.tsx), la carga y los tests.

/** Desde dónde el texto ocupa todo el ancho. */
export const NARROW = "(max-width: 1023px)";

/** Dónde va una lámina: x e y en % de la superficie, giro en grados, escala y fuerza. */
type Sheet = readonly [x: number, y: number, turn: number, scale: number, strength: number];
interface Light {
  base: string;
  /** El texto que va encima es blanco. */
  dark: boolean;
  /** Tamaño de los nombres de sus grupos, en rem. */
  size: number;
  leaf: Sheet;
  fold: Sheet;
  /** Cuánto suben las láminas, en %, para verse en el encabezado de un grupo. */
  lift: number;
  /** Dónde van con el texto a todo el ancho; si no dice, donde siempre. */
  narrow?: { leaf: Sheet; fold: Sheet };
}

/** Un color del tono de la marca. */
const tone = (l: number, c: number) => `oklch(${l} ${c} var(--brand-hue))`;

/** En el orden de los estantes de la despensa (food-shelves.ts, en core). */
export const LIGHTS: readonly Light[] = [
  {
    base: `radial-gradient(60% 90% at 78% 10%, ${tone(0.54, 0.12)}, transparent), linear-gradient(200deg, ${tone(0.44, 0.105)}, ${tone(0.28, 0.068)})`,
    dark: true,
    size: 4.5,
    leaf: [34, -38, -122, 1.15, 0.95],
    fold: [-34, 40, -20, 1.1, 0.55],
    lift: 26,
    narrow: { leaf: [72, -30, -24, 1, 0.95], fold: [-60, 30, -20, 1.1, 0.5] },
  },
  {
    base: `radial-gradient(60% 90% at 80% 0%, ${tone(0.995, 0.005)}, transparent), linear-gradient(200deg, ${tone(0.985, 0.01)}, ${tone(0.92, 0.04)})`,
    dark: false,
    size: 4.5,
    leaf: [-26, -26, 62, 1.2, 1],
    fold: [44, 18, 30, 1.1, 0.35],
    lift: 0,
  },
  {
    base: `radial-gradient(70% 90% at 20% 0%, ${tone(0.95, 0.035)}, transparent), linear-gradient(200deg, ${tone(0.88, 0.065)}, ${tone(0.81, 0.085)})`,
    dark: false,
    size: 3.25,
    leaf: [34, 0, -30, 1.15, 0.9],
    fold: [-36, 20, 60, 1, 0.4],
    lift: 0,
  },
  {
    base: `radial-gradient(70% 90% at 90% 10%, ${tone(0.82, 0.09)}, transparent), linear-gradient(160deg, ${tone(0.78, 0.1)}, ${tone(0.71, 0.115)})`,
    dark: false,
    size: 4.5,
    leaf: [-34, 10, 110, 1.1, 0.8],
    fold: [36, -20, 90, 1.1, 0.4],
    lift: 0,
  },
  {
    base: `radial-gradient(70% 90% at 10% 0%, ${tone(0.5, 0.11)}, transparent), linear-gradient(160deg, ${tone(0.47, 0.105)}, ${tone(0.36, 0.08)})`,
    dark: true,
    size: 4.5,
    leaf: [54, -16, -20, 1.15, 0.9],
    fold: [-30, 40, 40, 1.15, 0.3],
    lift: 0,
    narrow: { leaf: [84, 8, -14, 1, 0.9], fold: [-60, -30, 40, 1, 0.25] },
  },
];

const TITLES = ["Frescos", "Heladera", "Alacena", "Dulces y comidas al paso", "Bebidas"];
/** El estante de lo suelto toma la más clara, que es la más neutra. */
const LOOSE = 1;

/** Qué luz le toca a un estante. */
export function lightOf(shelf: string): number {
  const at = TITLES.indexOf(shelf);
  return at < 0 ? LOOSE : at;
}

/** Las propiedades de CSS de cada lámina, en el orden de `Sheet` (alimentos.css). */
export const SHEET_VARS = ["x", "y", "turn", "scale", "strength"] as const;

/** A dónde va todo lo que se mueve con un estante: el peso de cada tono, la hoja, el pliegue y cuánto suben. */
export function lightTarget(light: number, narrow: boolean): number[] {
  const to = LIGHTS[light] ?? LIGHTS[0]!;
  const { leaf, fold } = (narrow && to.narrow) || to;
  return [...LIGHTS.map((_, i) => (i === light ? 1 : 0)), ...leaf, ...fold, to.lift];
}
