import { arc, clamp, ease, mix, progress } from "./math.ts";
import type { Pose, Track } from "./poses/types.ts";

/** Centro y tamaño de un elemento, medidos desde el centro de su objeto. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Dónde está la píldora en el espacio de la escena. */
export interface Placement {
  x: number;
  y: number;
  z: number;
  rotateX: number;
  rotateY: number;
  rotateZ: number;
  scale: number;
  width: number;
  opacity: number;
}

const RAD = Math.PI / 180;

export function transformOf(pose: Pose, unit: number): string {
  const [x, y, z, rx, ry, rz, scale] = pose;
  return `translate3d(${x * unit}px,${y * unit}px,${z * unit}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg) scale(${scale * unit})`;
}

/** Pose de un objeto con `travel` (0..1) entre `scene` y la siguiente. Null si no está en ninguna. */
export function poseBetween(track: Track, scene: number, travel: number): Pose | null {
  const here = track.at[scene];
  const next = track.at[scene + 1];
  if (!travel) return here ?? null;
  if (!here && !next) return null;
  let start = here ?? track.enter?.[scene + 1] ?? track.from;
  const end = next ?? track.to;
  if (!start || !end) return null;
  // Una vuelta completa al llegar equivale a la misma pose sin la vuelta al salir.
  if (here && start[4] < -180) start = start.map((v, i) => (i === 4 ? v + 360 : v)) as unknown as Pose;
  const [from, to] = track.windows?.[scene] ?? (here && next ? [0, 1] : [0, 0.92]);
  const e = ease(progress(travel, from, to));
  return start.map((v, i) => mix(v, end[i]!, e)) as unknown as Pose;
}

/**
 * Lleva un punto de un plano al espacio de la escena, con la misma cuenta que hace CSS con
 * `translate3d · rotateX · rotateY · rotateZ · scale`: lo apoyado sigue pegado aunque el plano se mueva.
 */
export function dock(pose: Pose, box: Box, on: { scale: number; width: number; lift: number; unit: number }): Placement {
  const [px, py, pz, rx, ry, rz, planeScale] = pose;
  const s = planeScale * on.unit;
  const [a, b, c] = [rx * RAD, ry * RAD, rz * RAD];
  const lx = box.x * s;
  const ly = box.y * s;
  const x1 = lx * Math.cos(c) - ly * Math.sin(c);
  const y1 = lx * Math.sin(c) + ly * Math.cos(c);
  const x2 = x1 * Math.cos(b) + on.lift * Math.sin(b);
  const z2 = -x1 * Math.sin(b) + on.lift * Math.cos(b);
  return {
    x: px * on.unit + x2,
    y: py * on.unit + y1 * Math.cos(a) - z2 * Math.sin(a),
    z: pz * on.unit + y1 * Math.sin(a) + z2 * Math.cos(a),
    rotateX: rx,
    rotateY: ry < -180 ? ry + 360 : ry,
    rotateZ: rz,
    scale: on.scale * s,
    width: on.width,
    opacity: 1,
  };
}

/** Apoya la píldora (100 px de alto por diseño) sobre una fila. `fit` ajusta su alto al de la fila. */
export function dockRow(pose: Pose, box: Box, fit: number, lift: number, unit: number): Placement {
  const scale = Math.min((box.height / 100) * fit, box.width / 620);
  return dock(pose, box, { scale, width: (box.width / scale) * 0.99, lift, unit });
}

/** Una posición libre, en px de diseño desde el centro. */
export function free(pose: Pose, width: number, unit: number): Placement {
  const [x, y, z, rotateX, rotateY, rotateZ, scale] = pose;
  return { x: x * unit, y: y * unit, z: z * unit, rotateX, rotateY, rotateZ, scale: scale * unit, width, opacity: 1 };
}

export function mixPlacement(a: Placement, b: Placement, t: number): Placement {
  const out = { ...a };
  for (const key of Object.keys(a) as (keyof Placement)[]) out[key] = mix(a[key], b[key], t);
  return out;
}

/** El vuelo del hero: la respuesta "2" sale del chat, se estira en el aire y cae en la agenda. */
export function heroFlight(
  chat: { pose: Pose; box: Box },
  calendar: { pose: Pose; box: Box },
  state: { flight: number; bounce: number },
  view: { unit: number; mobile: boolean },
): Placement & { lift: number } {
  const { unit, mobile } = view;
  const sent = chat.box.height / 100;
  const landed = (calendar.box.height / 100) * (mobile ? 1.06 : 1.12);
  const a = dock(chat.pose, chat.box, { scale: sent, width: chat.box.width / sent, lift: 4, unit });
  const b = dock(calendar.pose, calendar.box, { scale: landed, width: (calendar.box.width / landed) * 1.02, lift: 10, unit });
  const e = ease(clamp(state.flight));
  const height = arc(e);
  const at = mixPlacement(a, b, e);
  at.width = mix(a.width, b.width, ease(progress(state.flight, 0.08, 0.45)));
  at.z = mix(a.z, b.z, e ** 3) + arc(e ** 1.5) * (mobile ? 150 : 240) * unit + state.bounce * 16 * unit;
  at.x -= height * (mobile ? 0 : 30) * unit;
  at.y -= height * (mobile ? 34 : 150) * unit;
  at.rotateZ -= height * 7;
  at.scale *= 1 + height * (mobile ? 0.9 : 1.15) + state.bounce * 0.09;
  return { ...at, lift: height + clamp(state.bounce) * 0.4 + 0.5 * e * (1 - height) };
}

/** La misma de `.stage` en film.css. */
const PERSPECTIVE = 2200;
/** Lo que un objeto pinta más allá de su caja: la sombra, un globo, una hoja levantada. */
const SPILL = 200;

/** Si algo del objeto puede llegar a la ventana. Lo que queda afuera no hace falta dibujarlo. */
export function onScreen(pose: Pose, size: { width: number; height: number }, screen: { width: number; height: number; unit: number }): boolean {
  const { unit } = screen;
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const sx of [-0.5, 0.5]) {
    for (const sy of [-0.5, 0.5]) {
      const box = { x: sx * size.width, y: sy * size.height, width: 0, height: 0 };
      const corner = dock(pose, box, { scale: 1, width: 0, lift: 0, unit });
      const depth = PERSPECTIVE - corner.z;
      if (depth <= 0) return true;
      const near = PERSPECTIVE / depth;
      [left, right] = [Math.min(left, corner.x * near), Math.max(right, corner.x * near)];
      [top, bottom] = [Math.min(top, corner.y * near), Math.max(bottom, corner.y * near)];
    }
  }
  const [halfWidth, halfHeight, spill] = [screen.width / 2, screen.height / 2, SPILL * unit];
  return left < halfWidth + spill && right > -halfWidth - spill && top < halfHeight + spill && bottom > -halfHeight - spill;
}
