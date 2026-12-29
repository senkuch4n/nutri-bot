import { appointmentFor, DEFAULT_SLOT } from "./slot.ts";
import { ThemeControl } from "./theme.ts";
import { SCENE } from "./timeline.ts";
import { Stage } from "./stage/stage.ts";
import { readView } from "./viewport.ts";
import type { FilmElements } from "./film.ts";

/** Movimiento reducido: la misma historia como una serie de cuadros quietos, uno por escena. */
export function startStill({ stage: hero, scenes, status }: FilmElements): void {
  const stages = scenes.map((scene, i) => {
    const el = i ? (hero.cloneNode(true) as HTMLElement) : hero;
    if (i) {
      el.setAttribute("aria-hidden", "true");
      el.inert = true;
    }
    scene.prepend(el);
    return new Stage(el);
  });

  const draw = () => {
    const view = readView(hero);
    stages.forEach((stage, scene) => {
      stage.resize(view);
      const { chatTail, chatStep } = stage.measures;
      // En el plan, el cuadro más claro es el borrador recién despegándose del papel.
      const hold = scene === SCENE.hero ? 0 : scene === SCENE.plan ? 0.1 : 1;
      stage.render({ scene, hold }, { flight: 1, chat: scene ? chatStep : chatTail, shift: 1, bounce: 0 });
    });
  };
  const choose = (index: number) => {
    const appointment = appointmentFor(index);
    for (const stage of stages) stage.choose(appointment);
    draw();
    return appointment;
  };

  new ThemeControl(scenes[SCENE.themes]!, status, draw);
  choose(DEFAULT_SLOT);
  // Un solo redibujo por cuadro, aunque lleguen varios avisos de tamaño.
  let raf = 0;
  addEventListener("resize", () => {
    raf ||= requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
  });
  document.fonts.ready.then(draw);
  stages[0]!.refs.slotButtons.forEach((button, index) =>
    button.addEventListener("click", () => (status.textContent = choose(index).announcement)),
  );
}
