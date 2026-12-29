import { arc, ease, easeOut, mix, progress } from "../math.ts";
import { dock, onScreen, transformOf, type Placement } from "../geometry.ts";
import type { Pose } from "../poses/types.ts";
import { SCENE } from "../timeline.ts";
import { heldAt, isNear, type Frame } from "./frame.ts";

const UNDO_SECONDS = 8;

/** El aviso: se revisa, hay 8 segundos para deshacerlo y sale a cada celular. */
export function paintBroadcast(frame: Frame): void {
  const sent = heldAt(frame, SCENE.broadcast);
  paintCard(frame, sent);
  frame.refs.recipients.forEach((_, i) => paintRecipient(frame, i, sent));
}

function paintCard({ refs, poses }: Frame, sent: number): void {
  if (!poses.broadcast) return;
  // Cada estado sale del todo antes de que entre el siguiente: nunca se leen dos encimados.
  const reviewed = progress(sent, 0.14, 0.17);
  const waiting = progress(sent, 0.17, 0.2);
  const expired = progress(sent, 0.52, 0.55);
  const gone = progress(sent, 0.55, 0.58);
  const titles = [
    [1 - reviewed, -reviewed],
    [waiting * (1 - expired), 1 - waiting - expired],
    [gone, 1 - gone],
  ] as const;
  refs.titles.forEach((title, i) => {
    const [opacity, offset] = titles[i]!;
    title.style.opacity = `${opacity}`;
    title.style.transform = `translateY(${offset * 12}px)`;
  });
  refs.reviewActions.style.opacity = `${1 - reviewed}`;
  refs.undoAction.style.opacity = `${waiting * (1 - expired)}`;
  const elapsed = progress(sent, 0.2, 0.52);
  const seconds = `${Math.max(1, Math.ceil(UNDO_SECONDS * (1 - elapsed)))}`;
  if (refs.undoSeconds.textContent !== seconds) refs.undoSeconds.textContent = seconds;
  refs.undoRing.style.strokeDashoffset = `${elapsed}`;
  refs.checks.forEach((check, i) => {
    const v = progress(sent, 0.66 + i * 0.035, 0.72 + i * 0.035);
    check.style.opacity = `${v}`;
    check.style.transform = `scale(${v})`;
  });
}

function paintRecipient(frame: Frame, i: number, sent: number): void {
  const { refs, measures, view, scene, travel, position } = frame;
  const device = refs.recipients[i]!;
  const flyer = refs.flyers[i]!;
  const visible = isNear(frame, SCENE.broadcast);
  device.style.visibility = visible ? "visible" : "hidden";
  flyer.style.visibility = "hidden";
  if (!visible) return;

  const { unit, mobile } = view;
  const arrived =
    scene === SCENE.assistant
      ? ease(progress(travel, 0.2 + i * 0.08, 0.68 + i * 0.08))
      : position.scene > SCENE.broadcast
        ? 1 - ease(progress(travel, i * 0.05, 0.6 + i * 0.05))
        : 1;
  const away = 1 - arrived;
  const [x, y, z, rx, ry, rz, scale] = view.poses.recipients[i]!;
  const pose: Pose = [x + away * (mobile ? 0 : 900), y + away * (mobile ? 700 : 260), z, rx, ry - away * 40, rz, scale];
  if (!onScreen(pose, measures.recipient, view)) {
    device.style.visibility = "hidden";
    return;
  }
  device.style.transform = transformOf(pose, unit);

  const start = 0.56 + i * 0.055;
  const flight = progress(sent, start, start + 0.2);
  refs.received[i]!.style.opacity = `${progress(flight, 0.93, 1)}`;
  if (flight <= 0 || flight >= 1 || !frame.poses.broadcast) return;

  // Sale de donde estaba el botón, que ya no está: la copia nunca pisa el mensaje de la tarjeta.
  const { dispatch } = measures;
  const button = { ...dispatch, x: dispatch.x - dispatch.width / 2 + 130 };
  const from = dock(frame.poses.broadcast, button, { scale: 0.7, width: 0, lift: 40, unit });
  const to = dock(pose, measures.inboxes[i]!, { scale: 0.9, width: 0, lift: 12, unit });
  const e = ease(flight);
  const height = arc(e);
  // Nace chica en el botón y crece opaca: dos copias seguidas no se transparentan entre sí.
  const grow = mix(0.15, 1, easeOut(progress(flight, 0, 0.4)));
  const at = (key: keyof Placement) => mix(from[key], to[key], e);
  flyer.style.visibility = "visible";
  flyer.style.opacity = `${progress(flight, 0, 0.04)}`;
  flyer.style.transform =
    `translate3d(${at("x")}px,${at("y") - height * (mobile ? -20 : 30) * unit}px,${at("z") + height * 200 * unit}px) ` +
    `rotateX(${at("rotateX")}deg) rotateY(${at("rotateY")}deg) rotateZ(${at("rotateZ") - height * 8}deg) scale(${at("scale") * (1 + height * 0.25) * grow})`;
}
