import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** FNV-1a de 32 bits: la misma semilla da el mismo dibujo en el servidor y en el cliente. */
function hash(seed: string): number {
  let h = 0x811c9dc5;
  for (const char of seed) h = Math.imul(h ^ char.codePointAt(0)!, 0x01000193);
  return h >>> 0;
}

/**
 * Posiciones y corrimientos de tono del degradado de una cuenta. Los tonos son relativos a `--brand-hue`, así
 * cada cuenta tiene su dibujo pero acompaña el color elegido.
 */
export function avatarVars(seed: string): Record<`--${string}`, string> {
  const h = hash(seed.trim().toLowerCase());
  const pick = (shift: number, min: number, max: number) => min + (((h >>> shift) & 0xff) / 255) * (max - min);
  return {
    "--avatar-x1": `${pick(0, 5, 45).toFixed(1)}%`,
    "--avatar-y1": `${pick(8, 0, 40).toFixed(1)}%`,
    "--avatar-x2": `${pick(16, 60, 100).toFixed(1)}%`,
    "--avatar-y2": `${pick(24, 45, 100).toFixed(1)}%`,
    "--avatar-warm": pick(4, 45, 85).toFixed(1),
    "--avatar-cool": pick(12, 55, 105).toFixed(1),
  };
}

/** Avatar (de la cuenta o de un paciente): degradado con grano generado a partir de `seed`. Decorativo: el nombre
 *  va al lado. `initials` van encima, a escala del avatar. `morphId`: elemento compartido del MorphDialog. */
export function AccountAvatar({
  seed,
  initials,
  className,
  morphId,
}: {
  seed: string;
  initials?: string;
  className?: string;
  morphId?: string;
}) {
  return (
    <span aria-hidden data-morph-id={morphId} className={cn("account-avatar", className)} style={avatarVars(seed) as CSSProperties}>
      {initials ? <span className="account-avatar-initials">{initials}</span> : null}
    </span>
  );
}
