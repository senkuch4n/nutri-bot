"use client";

import { useSyncExternalStore } from "react";
import { LIGHTS } from "./foods-lights";
import { readShelf } from "./foods-shelf";

// El marco de Alimentos, que comparten la pantalla y su carga (foods-loading.tsx): al llegar los alimentos la luz no cambia.

/** Los atributos de la superficie (alimentos.css). */
export const frameProps = (light: number, inside: boolean) => ({
  className: "foods-page ink-accent",
  "data-tone": LIGHTS[light]?.dark ? "dark" : "light",
  "data-inside": inside ? "" : undefined,
});

const never = () => () => {};

/**
 * El último estante que se usó. Al hidratar es `saved`, lo que leyó el servidor. Después lo sabe el navegador: al volver con Atrás, Next
 * trae la página que tenía guardada, de cuando el último era otro.
 */
export function useLastShelf(saved: string | null): string | null {
  return useSyncExternalStore(never, () => readShelf() ?? saved, () => saved);
}
