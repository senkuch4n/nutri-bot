import type { KeyboardEvent } from "react";
import { isShortcut } from "../recetas/held-press";

/** Con las flechas se va al más cercano en esa dirección, entre los grupos o en la lista (`data-cell`). */
export function onArrows(e: KeyboardEvent<HTMLElement>) {
  const way = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
  const focused = document.activeElement;
  const here = focused?.matches("[data-food], [data-group]") ? focused.closest<HTMLElement>("[data-cell]") : null;
  if (!way || isShortcut(e) || !here) return;
  e.preventDefault();
  const [right, down] = way as [number, number];
  const a = here.getBoundingClientRect();
  let best: HTMLElement | null = null;
  let least = Infinity;
  for (const cell of e.currentTarget.querySelectorAll<HTMLElement>("[data-cell]")) {
    if (cell === here) continue;
    const b = cell.getBoundingClientRect();
    const dx = b.left + b.width / 2 - a.left - a.width / 2;
    const dy = b.top + b.height / 2 - a.top - a.height / 2;
    const along = dx * right + dy * down;
    if (along < 8 || (right && Math.abs(dy) > a.height / 2)) continue;
    const aside = down ? Math.max(0, b.left - a.right, a.left - b.right) + Math.abs(dx) * 0.1 : Math.abs(dy);
    const cost = along + aside * 2.5;
    if (cost < least) [best, least] = [cell, cost];
  }
  if (!best) return;
  best.querySelector("button")?.focus({ preventScroll: true });
  best.scrollIntoView({ block: "nearest" });
}
