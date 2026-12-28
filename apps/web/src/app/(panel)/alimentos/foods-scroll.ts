/** Dónde queda la fila del alimento que se abre: donde estaba, o más arriba para que entre entero; nunca debajo de los títulos. */
export function restingTop(scroller: HTMLElement, head: HTMLElement | null, height: number, from: number): number {
  const seen = scroller.getBoundingClientRect();
  return Math.max(seen.top + (head?.offsetHeight ?? 0), Math.min(from, seen.bottom - height - 12));
}
