import { HeroClock } from "./hero-clock.ts";
import { onPress } from "./press.ts";
import { revealOnFocus } from "./reveal-focus.ts";
import { appointmentFor, DEFAULT_SLOT } from "./slot.ts";
import { Stage } from "./stage/stage.ts";
import { StatementPainter } from "./stage/paint-statement.ts";
import { needsReveal } from "./statement-motion.ts";
import { ThemeControl } from "./theme.ts";
import { approach, FILM_SCREENS, LAST_SCENE, locate, SCENE, SCENE_START, type FilmPosition } from "./timeline.ts";
import { readView } from "./viewport.ts";

const AUTOPLAY_DELAY = 1700;

export interface FilmElements {
  film: HTMLElement;
  stage: HTMLElement;
  scenes: HTMLElement[];
  status: HTMLElement;
}

/** La versión con movimiento: el scroll recorre la película, en los dos sentidos. */
export function startFilm({ film, stage: stageEl, scenes, status }: FilmElements): void {
  const stage = new Stage(stageEl);
  const clock = new HeroClock();
  const statements = scenes.map((scene) => new StatementPainter(scene.firstElementChild as HTMLElement));
  const pin = document.createElement("span");
  let screen = 0;
  let touched = false;
  let position: FilmPosition = { scene: 0, hold: 0 };
  let raf = 0;
  let last = 0;
  let resized = false;
  let drawn = false;

  const theme = new ThemeControl(scenes[SCENE.themes]!, status, () => {
    drawn = false;
    wake();
  });

  const target = () => locate((scrollY - film.offsetTop) / screen);

  function layout(): void {
    screen = stageEl.clientHeight;
    document.documentElement.style.setProperty("--film", `${(FILM_SCREENS + 1) * screen}px`);
    pin.style.top = `${SCENE_START[LAST_SCENE]! * screen + 4}px`;
    stage.resize(readView(stageEl));
  }

  function wake(): void {
    // Sin la clase, la página volvió a la versión de texto.
    if (raf || !document.documentElement.classList.contains("js")) return;
    last = 0;
    raf = requestAnimationFrame(tick);
  }

  function tick(now: number): void {
    raf = 0;
    let changed = resized;
    if (resized) {
      resized = false;
      layout();
      if (clock.flight >= 1 && !clock.playing) clock.settle(stage.measures.chatTail);
    }
    const seconds = last ? (now - last) / 1000 : 0.016;
    last = now;
    const next = approach(position, target(), seconds);
    const { scene, hold } = position;
    position = next.position;
    theme.follow(position.scene === SCENE.themes ? position.hold : position.scene > SCENE.themes ? 1 : 0);
    const { busy, landed } = clock.step(Math.min(0.034, seconds), position.scene, stage.measures.chatTail);
    if (landed && touched) status.textContent = stage.appointment.announcement;
    // Al levantarse la última escena la película está quieta: no se vuelve a dibujar.
    changed ||= busy || landed || !drawn || scene !== position.scene || hold !== position.hold;
    if (!changed) return;
    drawn = true;
    stage.render(position, clock);
    const { phone } = stage.refs.objects;
    const away = position.scene > 0.4;
    if (phone.inert !== away) phone.inert = away;
    statements.forEach((statement, i) => statement.paint(position.scene - i));
    if (busy || !next.settled) raf = requestAnimationFrame(tick);
  }

  function choose(index: number): void {
    stage.choose(appointmentFor(index));
    clock.start(stage.measures.chatStep);
    status.textContent = "";
    wake();
  }

  onPress(stage.refs.slotButtons, (index) => {
    touched = true;
    choose(index);
  });

  // "#precio" tiene que llevar al momento de la película, no al bloque superpuesto.
  const price = scenes[LAST_SCENE]!;
  pin.id = price.id;
  pin.className = "film-pin";
  price.removeAttribute("id");
  film.append(pin);

  // Con teclado, el foco lleva a la escena del link; los horarios del chat son del hero.
  const goTo = (i: number) => scrollTo(0, film.offsetTop + SCENE_START[i]! * screen + (i ? 4 : 0));
  [...scenes, stage.refs.objects.phone].forEach((region, i) => {
    const scene = i < scenes.length ? i : SCENE.hero;
    revealOnFocus(region, { hidden: () => needsReveal(position.scene - scene), show: () => goTo(scene) });
  });

  layout();
  if (location.hash === `#${pin.id}`) pin.scrollIntoView({ behavior: "instant" });
  position = target();
  if (position.scene > 0) clock.settle(stage.measures.chatTail);
  // El primer cuadro se pinta ya: nunca se ve la película sin ubicar.
  tick(performance.now());
  addEventListener("scroll", wake, { passive: true });
  // Se vuelve a medir una sola vez por cuadro, aunque lleguen varios avisos de tamaño.
  const remeasure = () => {
    resized = true;
    wake();
  };
  addEventListener("resize", remeasure);
  // La tipografía cambia las medidas: se vuelve a medir cuando termina de cargar.
  document.fonts.ready.then(remeasure);
  setTimeout(() => {
    if (!touched && document.documentElement.classList.contains("js") && !clock.playing && clock.flight < 1) choose(DEFAULT_SLOT);
  }, AUTOPLAY_DELAY);
}
