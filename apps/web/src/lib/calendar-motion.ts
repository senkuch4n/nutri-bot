import { animate } from "motion/react";
import type { CalendarMove } from "./calendar-route";
import { springs } from "./motion";

// Cambio de período o de vista del calendario. El período que se va queda como una copia inerte que sale por un
// lado mientras el nuevo entra por el otro. La grilla viva nunca se escala: FullCalendar mide las pastillas en
// pantalla al dibujar (getBoundingClientRect) y con escala quedarían mal ubicadas; el zoom lo hace la copia.

const GHOST_CLASS = "calendar-ghost";
/** Recorrido del deslizamiento, en px: insinúa la dirección sin cruzar toda la pantalla. */
const TRAVEL = 44;
const ZOOM = 0.05;
/** La copia se apaga antes de que el período nuevo termine de aparecer: así no se leen los dos encimados. */
const GHOST_FADE = { duration: 0.14, ease: "easeOut" } as const;
const ENTER_FADE = { duration: 0.3, delay: 0.06, ease: "easeOut" } as const;

function liveGrid(stage: HTMLElement): HTMLElement | null {
  return stage.querySelector<HTMLElement>(`.fc:not(.${GHOST_CLASS})`);
}

/** Copia de lo que se ve ahora. Se toma antes de navegar y se muestra recién en `playCalendarMove`. */
export function snapshotCalendar(stage: HTMLElement | null): HTMLElement | null {
  const grid = stage && liveGrid(stage);
  if (!grid) return null;
  const ghost = grid.cloneNode(true) as HTMLElement;
  ghost.classList.add(GHOST_CLASS);
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  ghost.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
  // Las entradas en CSS volverían a empezar en la copia.
  ghost.querySelectorAll(".appt-reveal, .day-enter, .home-enter").forEach((el) => el.classList.remove("appt-reveal", "day-enter", "home-enter"));
  return ghost;
}

export function playCalendarMove(
  stage: HTMLElement | null,
  move: CalendarMove,
  ghost: HTMLElement | null,
  reduced: boolean,
) {
  const grid = stage && liveGrid(stage);
  // Entre meses, los nombres de los días son los mismos: se quedan quietos y solo se mueven las casillas.
  const monthToMonth = move.kind === "slide" && Boolean(grid?.querySelector(".fc-dayGridMonth-view"));
  const target = grid?.querySelector<HTMLElement>(monthToMonth ? ".fc-daygrid-body" : ".fc-view-harness");
  if (!stage || !target) return;
  // Clics seguidos: queda una sola copia, y el período nuevo arranca de inmediato.
  stage.querySelectorAll(`.${GHOST_CLASS}`).forEach((el) => el.remove());
  if (reduced) {
    animate(target, { opacity: [0, 1] }, { duration: 0.2 });
    return;
  }
  const slide = move.kind === "slide";
  animate(target, { opacity: [0, 1], x: [slide ? move.dir * TRAVEL : 0, 0] }, { ...springs.standard, opacity: ENTER_FADE });
  if (!ghost) return;
  if (monthToMonth) ghost.querySelector<HTMLElement>(".fc-scrollgrid-section-header")?.style.setProperty("visibility", "hidden");
  stage.appendChild(ghost);
  const exit = slide ? { x: [0, -move.dir * TRAVEL] } : { scale: [1, 1 + move.dir * ZOOM] };
  animate(ghost, { opacity: [1, 0], ...exit }, { ...springs.quick, opacity: GHOST_FADE }).then(() => ghost.remove());
}

/** «Hoy»: el número del día late una vez, para encontrarlo de un vistazo. */
export function pulseToday(stage: HTMLElement | null) {
  const day = stage && liveGrid(stage)?.querySelector<HTMLElement>(
    ".fc-day-today .fc-daygrid-day-number, .fc-col-header-cell.fc-day-today .fc-col-header-cell-cushion",
  );
  if (day) animate(day, { scale: [1, 1.25, 1] }, { duration: 0.5, ease: "easeInOut" });
}
