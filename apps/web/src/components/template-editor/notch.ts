import { projectMomentum, rubberband } from "@/lib/motion";

// El piso que se abre debajo de la columna elegida: su contorno, y a qué columna va cuando se lo arrastra. Puro.

export interface ColumnBox {
  /** Desde el borde izquierdo de la franja. */
  left: number;
  width: number;
}
export interface Notch {
  left: number;
  right: number;
  /** Cuánto sube el piso. */
  rise: number;
  /** Ancho de la franja y alto del dibujo; el piso está en `height`. */
  width: number;
  height: number;
}

/** Cuánto más ancho que la columna es el piso, de cada lado. */
export const NOTCH_PAD = 6;
const CURVE = 16;
const BAND_CORNER = 28;
/** Con menos lugar que este hasta el borde, el piso se abre hasta la esquina: una tira tan fina de franja se lee como un error. */
const GONE = 18;
const FULL = CURVE + BAND_CORNER;

const round = (n: number) => Math.round(n * 100) / 100;

/** Lo que queda de franja entre el piso y el borde. Cerca del borde se levanta hasta desaparecer, sin saltos. */
function shoulder(room: number, rise: number) {
  const left = Math.min(1, Math.max(0, (room - GONE) / (FULL - GONE)));
  const finger = rise * left;
  const curve = Math.min(CURVE, finger / 2);
  return { whole: left === 1, finger, curve, corner: Math.max(0, Math.min(BAND_CORNER, room - curve)) };
}

/** Contorno del piso, como `d` de un path de SVG. */
export function notchPath({ left, right, rise, width, height }: Notch): string {
  if (rise < 0.5) return "";
  const top = height - rise;
  const [l, r] = [shoulder(left, rise), shoulder(width - right, rise)];
  const [footL, footR] = [top + l.finger, top + r.finger];
  const arc = (radius: number, sweep: 0 | 1, x: number, y: number) => `A${round(radius)} ${round(radius)} 0 0 ${sweep} ${round(x)} ${round(y)}`;
  return [
    l.whole
      ? `M${round(left - l.curve)} ${height}`
      : `M0 ${height}V${round(footL - l.corner)}${arc(l.corner, 0, l.corner, footL)}H${round(left - l.curve)}`,
    arc(l.curve, 0, left, footL - l.curve),
    `V${round(top + l.curve)}`,
    arc(l.curve, 1, left + l.curve, top),
    `H${round(right - r.curve)}`,
    arc(r.curve, 1, right, top + r.curve),
    `V${round(footR - r.curve)}`,
    arc(r.curve, 0, right + r.curve, footR),
    r.whole ? "" : `H${round(width - r.corner)}${arc(r.corner, 0, width, footR - r.corner)}V${height}`,
    "Z",
  ].join("");
}

const centerOf = ({ left, width }: ColumnBox) => left + width / 2;

/** La columna a la que va el piso si se lo suelta en `center` con esa velocidad (px/s): a donde iba, no a donde estaba. */
export function nearestColumn(columns: readonly ColumnBox[], center: number, velocity: number): number {
  const goal = center + projectMomentum(velocity, 0.99);
  const distances = columns.map((column) => Math.abs(centerOf(column) - goal));
  return distances.indexOf(Math.min(...distances));
}

/** Dónde queda el centro del piso al arrastrarlo: con el puntero, y resistiendo más allá de la primera y la última. */
export function scrubCenter(columns: readonly ColumnBox[], center: number): number {
  const [first, last] = [columns[0]!, columns.at(-1)!];
  const [min, max] = [centerOf(first), centerOf(last)];
  if (center < min) return min + rubberband(center - min, first.width);
  if (center > max) return max + rubberband(center - max, last.width);
  return center;
}

/** Con cuánto impulso se soltó (px/s): lo que se movió en los últimos 80 ms. */
export function releaseVelocity(samples: readonly { x: number; t: number }[], now: number): number {
  const recent = samples.filter(({ t }) => now - t <= 80);
  const [from, to] = [recent[0], recent.at(-1)];
  if (!from || !to || to.t === from.t) return 0;
  return ((to.x - from.x) / (to.t - from.t)) * 1000;
}
