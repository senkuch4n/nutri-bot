import { arc, clamp, ease, easeOut, progress } from "../math.ts";
import type { Pose, TrackName } from "../poses/types.ts";
import { onScreen, poseBetween, transformOf } from "../geometry.ts";
import { SCENE } from "../timeline.ts";
import { heldAt, isNear, show, type Frame } from "./frame.ts";

const CALENDAR_ROW = 32;
/** Coseno del giro por debajo del cual el celular muestra el canto. */
const SIDEWAYS = 0.36;

/** La plata de la seña: 0 en el link de pago, 1 en el turno. */
export const moneyAt = (frame: Frame) => progress(heldAt(frame, SCENE.deposit), 0.1, 0.55);

export function paintPoses(frame: Frame): void {
  const { refs, measures, view, scene, travel, hero } = frame;
  for (const name of Object.keys(refs.objects) as TrackName[]) {
    let pose = poseBetween(view.poses.tracks[name], scene, travel);
    // En el celular la agenda queda detrás: el teléfono baja un poco para mostrar dónde cae.
    if (pose && name === "phone" && scene === SCENE.hero && view.mobile) {
      const dip = 26 * arc(clamp(hero.flight)) * (1 - travel);
      pose = pose.map((v, i) => (i === 1 ? v + dip : v)) as unknown as Pose;
    }
    if (pose && !onScreen(pose, measures.sizes[name], view)) pose = null;
    frame.poses[name] = pose;
    const el = refs.objects[name];
    el.style.visibility = pose ? "visible" : "hidden";
    if (pose) el.style.transform = transformOf(pose, view.unit);
  }
}

export function paintPhone(frame: Frame): void {
  const { refs, view, position, hero, measures } = frame;
  const pose = frame.poses.phone;
  if (pose) {
    refs.objects.phone.toggleAttribute("data-sideways", Math.abs(Math.cos(pose[4] / 57.3)) < SIDEWAYS);
    // Correr el reflejo repinta la pantalla entera: en viaje va de a 24 px (casi no se ve), y de espaldas no hace falta.
    const step = frame.resting ? 1 : 24;
    if (Math.cos(pose[4] / 57.3) > 0) refs.glass.style.transform = `translateX(${Math.round((Math.sin(pose[4] / 57.3) * 110) / step) * step}px)`;
    const current = position.scene < 0.5 ? 0 : position.scene < SCENE.directory ? 1 : 2;
    refs.screens.forEach((screen, i) => show(screen, i === current ? 1 : 0));
  }
  if (position.scene < 1) {
    refs.messages.style.transform = `translateY(${measures.chatTail - hero.chat}px)`;
    refs.sent.style.opacity = hero.flight > 0 ? "1" : "0";
  }
  const read = position.scene >= SCENE.price ? 180 : ease(progress(heldAt(frame, SCENE.templates), 0.1, 1)) * (view.mobile ? 120 : 150);
  refs.planScroll.style.transform = `translateY(${-read}px)`;
  refs.paidMessage.style.opacity = `${progress(moneyAt(frame), 0.9, 1)}`;
}

/** Fila que ocupa el turno nuevo. En el celular la celda muestra dos. */
export const calendarRow = ({ appointment, view }: Frame) => Math.min(appointment.calendarRow, view.mobile ? 1 : 2);

export function paintCalendar(frame: Frame): void {
  if (!isNear(frame, SCENE.hero)) return;
  const { refs, hero, appointment, position } = frame;
  refs.booked.forEach((event, i) => {
    const row = i + (appointment.pushed[i] ? hero.shift : 0);
    event.style.transform = `translateY(${row * CALENDAR_ROW}px)`;
  });
  refs.newEvent.style.transform = `translateY(${calendarRow(frame) * CALENDAR_ROW}px)`;
  refs.newEvent.style.opacity = position.scene > 0.02 ? "1" : "0";
  refs.glow.style.opacity = `${Math.max(clamp(hero.bounce) * 0.95, 0.24 * progress(hero.flight, 0.8, 1))}`;
}

/** Lo cobrado suma recién cuando el turno llega a la lista. */
export function paintPayments(frame: Frame): void {
  const { refs, position, scene, travel } = frame;
  const at = position.scene;
  const arrival = at > SCENE.payments ? 1 : at === SCENE.payments ? 0.8 + 0.2 * position.hold : scene === SCENE.deposit ? travel : 0;
  const roll = ease(progress(arrival, 0.62, 0.92));
  refs.totalBefore.style.opacity = `${1 - progress(roll, 0, 0.6)}`;
  refs.totalBefore.style.transform = `translateY(${-roll * 40}px)`;
  refs.totalAfter.style.opacity = `${progress(roll, 0.4, 1)}`;
  refs.totalAfter.style.transform = `translateY(${(1 - roll) * 40}px)`;
}

/** La evolución se dibuja al llegar a la ficha. */
export function paintRecord(frame: Frame): void {
  if (!frame.poses.record) return;
  const { refs, position, travel } = frame;
  const at = position.scene;
  const grow = at < SCENE.record ? progress(travel, 0.72, 1) * 0.55 : at === SCENE.record ? 0.55 + 0.45 * progress(position.hold, 0, 0.6) : 1;
  refs.weightBars.forEach(({ value, bar }, i) => {
    const v = easeOut(progress(grow, i * 0.15, i * 0.15 + 0.4));
    bar.style.transform = `scaleY(${v})`;
    value.style.opacity = `${progress(v, 0.6, 1)}`;
  });
  refs.measures.forEach((line, i) => {
    line.style.transform = `scaleX(${easeOut(progress(grow, 0.2 + i * 0.12, 0.6 + i * 0.12))})`;
  });
}

/** El borrador se despega del papel, comida por comida. */
export function paintPlan(frame: Frame): void {
  if (!frame.poses.plan) return;
  const { refs, position, travel, view } = frame;
  const at = position.scene;
  const drawn = at < SCENE.plan ? progress(travel, 0.6, 1) * 0.3 : at === SCENE.plan ? 0.3 + 0.7 * progress(position.hold, 0, 0.7) : 1;
  const back = at > SCENE.plan ? 1 - ease(progress(travel, 0, 0.5)) : 1;
  const [rise, step, drop] = view.mobile ? [70, 6, 60] : [120, 14, 104];
  refs.meals.forEach(({ el, shadow, sheet, foods }, i) => {
    const start = i * 0.17;
    const v = easeOut(progress(drawn, start, start + 0.45)) * back;
    el.style.transform = `translate3d(0,0,${v * rise + i * step * v}px)`;
    sheet.style.opacity = `${progress(v, 0.02, 0.3)}`;
    shadow.style.transform = `translate3d(${v * 26}px,${v * 34}px,${-v * drop}px)`;
    shadow.style.opacity = `${v * 0.5}`;
    foods.forEach((food, n) => (food.style.opacity = `${progress(drawn, start + 0.16 + n * 0.06, start + 0.34 + n * 0.06)}`));
  });
}
