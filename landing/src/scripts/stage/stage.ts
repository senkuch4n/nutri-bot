import { appointmentFor, DEFAULT_SLOT, type Appointment } from "../slot.ts";
import { LAST_SCENE, type FilmPosition } from "../timeline.ts";
import type { Frame, HeroState, View } from "./frame.ts";
import { AssistantPainter } from "./paint-assistant.ts";
import { paintBroadcast } from "./paint-broadcast.ts";
import { paintCalendar, paintDesigner, paintPayments, paintPhone, paintPlan, paintPoses, paintRecord } from "./paint-objects.ts";
import { paintToken } from "./paint-token.ts";
import { collectRefs, measure, type Measures, type Refs } from "./refs.ts";

/** El escenario: dibuja cualquier momento de la película a partir de su posición, sin memoria. */
export class Stage {
  readonly refs: Refs;
  measures!: Measures;
  appointment: Appointment = appointmentFor(DEFAULT_SLOT);

  private view!: View;
  private readonly assistant = new AssistantPainter();

  constructor(root: HTMLElement) {
    this.refs = collectRefs(root);
    // Desde acá las posiciones las pone el script: deja de valer la pose fija de los estilos.
    root.setAttribute("data-ready", "");
  }

  resize(view: View): void {
    this.view = view;
    this.measures = measure(this.refs);
  }

  choose(appointment: Appointment): void {
    this.appointment = appointment;
    const { refs } = this;
    for (const el of refs.times) el.textContent = appointment.time;
    for (const el of refs.numbers) el.textContent = appointment.number;
    refs.firstTime.textContent = appointment.first.time;
    refs.firstPatient.textContent = appointment.first.patient;
    refs.slotButtons.forEach((button, i) => button.setAttribute("aria-pressed", `${i === appointment.index}`));
  }

  render(position: FilmPosition, hero: HeroState): void {
    const scene = Math.min(LAST_SCENE - 1, Math.floor(position.scene));
    const frame: Frame = {
      refs: this.refs,
      measures: this.measures,
      view: this.view,
      position,
      scene,
      travel: position.scene >= LAST_SCENE ? 1 : position.scene - scene,
      resting: Number.isInteger(position.scene),
      poses: {} as Frame["poses"],
      hero,
      appointment: this.appointment,
    };
    paintPoses(frame);
    paintPhone(frame);
    paintCalendar(frame);
    paintPayments(frame);
    paintRecord(frame);
    paintPlan(frame);
    paintDesigner(frame);
    this.assistant.paint(frame);
    paintBroadcast(frame);
    paintToken(frame);
  }
}
