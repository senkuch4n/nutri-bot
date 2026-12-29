import { foodShelves } from "@nutri-bot/core";
import { foodGroupShortLabel } from "@/lib/food-groups";

// En qué estante se está. El último que se usó queda en una cookie, como el ancho de la sidebar: el servidor ya dibuja ese y nada
// salta al llegar.

/** Cookie con el nombre del último estante. */
export const SHELF_COOKIE = "nb-alimentos-estante";

/** null si no hay, si está rota o si el navegador no deja guardar. */
export function readShelf(): string | null {
  try {
    const mine = document.cookie.split("; ").find((c) => c.startsWith(`${SHELF_COOKIE}=`));
    return mine ? decodeURIComponent(mine.slice(SHELF_COOKIE.length + 1)) : null;
  } catch {
    return null;
  }
}

export function rememberShelf(shelf: string): void {
  try {
    document.cookie = `${SHELF_COOKIE}=${encodeURIComponent(shelf)}; path=/; max-age=31536000; samesite=lax`;
  } catch {
    // Con el almacenamiento bloqueado se empieza siempre en el primero.
  }
}

/** El estante donde se guarda un grupo. */
export const shelfOfGroup = (group: string): string => foodShelves([{ group }])[0]!.title;

/** Con cuál se empieza: el del grupo que pide la dirección, el último que se usó o el primero. */
export function startShelf(shelves: readonly string[], { group, remembered }: { group: string; remembered: string | null }): string {
  if (group) return shelfOfGroup(group);
  return remembered !== null && shelves.includes(remembered) ? remembered : (shelves[0] ?? "");
}

/** A cuál lleva una tecla; null si no es para esto. */
export function nextShelf(key: string, at: number, count: number): number | null {
  const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: count - 1 }[key];
  return to === undefined ? null : (to + count) % count;
}

/** Adentro de Bebidas, «Bebidas con azúcar» es «Con azúcar». */
export function groupNameIn(group: string, shelf: string): string {
  const name = foodGroupShortLabel(group);
  return shelf === "Bebidas" ? name.replace(/^Bebidas (.)/, (_, first: string) => first.toUpperCase()) : name;
}
