import type { Pose, PoseSet } from "./types.ts";

/** Alto de pantalla, en px de diseño, en el que los horarios del chat entran justo. */
const FITS = 844;

/** En pantallas más bajas, el celular del hero sube lo que falta. La misma cuenta está en Phone.astro. */
export function fitPhone(poses: PoseSet, height: number): PoseSet {
  const lift = Math.max(0, (FITS - height) / 2);
  if (!lift) return poses;
  const { phone } = poses.tracks;
  const hero = phone.at[0]!.map((value, i) => (i === 1 ? value - lift : value)) as unknown as Pose;
  return { ...poses, tracks: { ...poses.tracks, phone: { ...phone, at: { ...phone.at, 0: hero } } } };
}
