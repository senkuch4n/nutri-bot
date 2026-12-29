import { clamp } from "../math.ts";
import { revealOnFocus } from "../reveal-focus.ts";
import { StatementPainter } from "../stage/paint-statement.ts";
import { closingMotion } from "./closing-motion.ts";
import { Wordmark } from "./wordmark.ts";

/** El radio de la hoja de trabajo del panel. */
const SHEET_RADIUS = 28;

interface ClosingElements {
  film: HTMLElement;
  footer: HTMLElement;
  header: HTMLElement;
}

/** El cierre: la película se levanta como una hoja y debajo, de noche, aparece quién la hizo. */
export function startClosing({ film, footer, header }: ClosingElements, still: boolean): void {
  const root = document.documentElement;
  const statement = still ? null : new StatementPainter(footer.querySelector<HTMLElement>("[data-closing-copy]")!);
  let wordmark: Wordmark | null = null;
  let shown = 0;
  let raf = 0;
  let last = 0;
  let resized = false;

  /** Cuántos px de noche asoman por debajo de la película. */
  const uncovered = () => Math.max(0, innerHeight - film.getBoundingClientRect().bottom);
  // Con zoom o pantallas bajas el pie es más alto que la ventana: se completa cuando ya no queda más por bajar.
  const target = () => clamp(uncovered() / Math.min(footer.offsetHeight, innerHeight));

  function wake(): void {
    if (!raf && root.classList.contains("js")) raf = requestAnimationFrame(tick);
  }

  function tick(now: number): void {
    raf = 0;
    const seconds = last ? Math.min((now - last) / 1000, 0.1) : 0.016;
    last = now;
    if (resized) {
      resized = false;
      wordmark?.resize();
    }
    const night = uncovered();
    const to = target();
    footer.toggleAttribute("data-awake", night > 0);
    root.toggleAttribute("data-night", night > 0);
    root.style.setProperty("--sheet-radius", `${Math.min(SHEET_RADIUS, night)}px`);
    // La hoja se lleva el encabezado: nunca queda flotando sobre la noche.
    header.style.transform = `translateY(${Math.min(0, innerHeight - night - header.offsetHeight)}px)`;

    shown += (to - shown) * (1 - Math.exp(-seconds * 14));
    const settled = Math.abs(to - shown) < 0.0005;
    if (settled) shown = to;
    const { gather, distance } = closingMotion(shown);
    statement?.paint(distance);
    const moving = wordmark?.draw(still ? 1 : gather, seconds) ?? false;
    if (!settled || moving) wake();
    else last = 0;
  }

  // Lejos del final el pie espera en su lugar, fuera de la pantalla: tapado también costaría pintarlo.
  const approach = () => {
    const { bottom } = film.getBoundingClientRect();
    footer.toggleAttribute("data-near", bottom < innerHeight * 1.5);
    if (bottom < innerHeight || shown > 0 || footer.hasAttribute("data-awake")) wake();
  };
  addEventListener("scroll", approach, { passive: true });
  const remeasure = () => {
    resized = true;
    wake();
  };
  addEventListener("resize", remeasure);
  // El pie está debajo de la película: si el foco llega por teclado, hay que descubrirlo.
  revealOnFocus(footer, {
    hidden: () => target() < 0.99,
    show: (link) => {
      // En ventanas bajas el pie no entra entero: se va hasta el link, no hasta el final.
      if (footer.offsetHeight > innerHeight) link.scrollIntoView({ block: "center" });
      else scrollTo(0, root.scrollHeight);
    },
  });
  if (!still) {
    footer.addEventListener("pointermove", ({ pointerType, clientX: x, clientY: y }) => {
      if (pointerType !== "mouse") return;
      wordmark?.point({ x, y });
      wake();
    });
    footer.addEventListener("pointerleave", () => {
      wordmark?.point(null);
      wake();
    });
  }

  approach();
  wake();
  const box = footer.querySelector<HTMLElement>("[data-wordmark]")!;
  // Si el logo no se pudo leer, queda la imagen.
  Wordmark.create(box)
    .catch(() => null)
    .then((made) => {
      // Sin la clase, el arranque falló y la página volvió a la versión de texto.
      if (!made || !root.classList.contains("js")) return;
      wordmark = made;
      box.setAttribute("data-dotted", "");
      remeasure();
    });
}
