// Una curva suave por unos pocos valores en el tiempo. Todo en porcentajes de su caja: el SVG se estira con ella y los puntos
// se ubican con CSS, sin medir nada.

export interface CurveValue {
  at: number;
  value: number;
}
export interface CurvePoint {
  x: number;
  y: number;
}

/** De todo el ancho, la parte que se reparte por igual: así dos fechas seguidas no se pisan. */
const EVEN = 0.45;

const round = (n: number) => Math.round(n * 100) / 100;

/** `values` del más viejo al más nuevo. `y` crece hacia abajo, como en pantalla. */
export function curvePoints(values: readonly CurveValue[]): CurvePoint[] {
  const start = values[0]?.at ?? 0;
  const span = (values.at(-1)?.at ?? 0) - start;
  const all = values.map((v) => v.value);
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const steps = values.length - 1;
  return values.map(({ at, value }, i) => ({
    x: steps === 0 ? 100 : round(100 * (EVEN * (i / steps) + (1 - EVEN) * (span ? (at - start) / span : i / steps))),
    y: high === low ? 50 : round(100 * ((high - value) / (high - low))),
  }));
}

/** El trazo, que llega horizontal a cada punto: no inventa subidas ni bajadas entre medio. */
export function softPath(points: readonly CurvePoint[]): string {
  if (points.length < 2) return "";
  return points.reduce((path, { x, y }, i) => {
    const from = points[i - 1];
    if (!from) return `M${x} ${y}`;
    const reach = (x - from.x) * 0.45;
    return `${path}C${round(from.x + reach)} ${from.y} ${round(x - reach)} ${y} ${x} ${y}`;
  }, "");
}
