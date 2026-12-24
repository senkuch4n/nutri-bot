/** Paginación de listas ya cargadas. Las páginas se cuentan desde 1. */

/** Cantidad de páginas; con la lista vacía es 1. */
export function pageCount(items: number, size: number): number {
  return Math.max(1, Math.ceil(items / size));
}

/** Lugares de la barra de páginas: hasta 7 van todas; con más, siempre 7 lugares (la primera, la última,
 *  las vecinas de la actual y los saltos), para que los botones no se corran al avanzar. */
export function pageSlots(page: number, pages: number): (number | "gap")[] {
  const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  if (pages <= 7) return range(1, pages);
  if (page <= 4) return [...range(1, 5), "gap", pages];
  if (page >= pages - 3) return [1, "gap", ...range(pages - 4, pages)];
  return [1, "gap", page - 1, page, page + 1, "gap", pages];
}

export const PAGINATION_TEXT = {
  label: "Páginas",
  previous: "Página anterior",
  next: "Página siguiente",
  page: (n: number) => `Página ${n}`,
  status: (page: number, pages: number) => `Página ${page} de ${pages}`,
} as const;
