import { arc, ease, progress } from "../math.ts";
import { SCENE } from "../timeline.ts";
import { heldAt, show, type Frame } from "./frame.ts";
import { createOrb, type DrawOrb } from "./orb.ts";

/** El Asistente: la esfera gira con el scroll y la respuesta ya incluye el turno nuevo. */
export class AssistantPainter {
  // undefined: todavía no se probó; null: sin WebGL, queda la versión CSS.
  private draw: DrawOrb | null | undefined;

  paint(frame: Frame): void {
    const { refs, scene, travel, position, appointment, measures } = frame;
    const aurora = scene === SCENE.assistant - 1 ? ease(progress(travel, 0.4, 1)) : scene === SCENE.assistant ? 1 - ease(progress(travel, 0, 0.6)) : 0;
    show(refs.aurora, aurora);
    if (!frame.poses.orb) return;

    const held = heldAt(frame, SCENE.assistant);
    const turn = (position.scene + held * 0.6) * 5.5;
    if (this.draw === undefined) this.start(frame);
    if (this.draw) {
      this.draw(turn, 0.35 + 0.4 * arc(progress(held, 0, 0.6)));
    } else {
      refs.orbDeep.style.transform = `rotate(${turn * 34}deg)`;
      refs.orbLime.style.transform = `rotate(${-turn * 49}deg)`;
    }
    refs.answerRows.forEach((row, i) => {
      row.style.transform = `translateY(${appointment.assistantRows[i]! * measures.answerRow}px)`;
    });
  }

  private start({ refs }: Frame): void {
    const { canvas, orb } = refs;
    const live = (on: boolean) => {
      canvas.hidden = !on;
      orb.toggleAttribute("data-live", on);
    };
    this.draw = createOrb(canvas);
    live(this.draw !== null);
    canvas.addEventListener("webglcontextlost", () => {
      this.draw = null;
      live(false);
    });
  }
}
