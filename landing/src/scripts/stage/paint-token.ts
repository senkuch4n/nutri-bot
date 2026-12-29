import { arc, clamp, ease, mix, progress } from "../math.ts";
import { dock, dockRow, free, heroFlight, mixPlacement, type Placement } from "../geometry.ts";
import type { TrackName } from "../poses/types.ts";
import { SCENE } from "../timeline.ts";
import { compactLabel, compactName, tokenLabels, tokenTravel } from "../token-path.ts";
import { show, type Frame } from "./frame.ts";
import { calendarRow, moneyAt } from "./paint-objects.ts";

/** La píldora del paciente: un solo objeto con un lugar en cada escena. */
export function paintToken(frame: Frame): void {
  const { refs, view, scene, travel, resting, hero, position } = frame;
  const { unit } = view;
  const money = moneyAt(frame);
  const e = tokenTravel(travel);
  const start = placeAt(frame, scene);
  const at = travel ? mixPlacement(start, placeAt(frame, scene + 1), e) : { ...start };
  const height = arc(e);
  const high = scene === SCENE.deposit || scene === SCENE.payments;
  at.z += height * (high ? 240 : 170) * unit;
  at.y -= height * (scene === SCENE.hero ? 20 : 60) * unit;
  at.rotateZ += height * (scene % 2 ? 5 : -5);
  // En el aviso se suma a la fila de pacientes: llega hecha avatar y se funde ahí, sin pasar por el texto.
  if (scene === SCENE.assistant) at.opacity = 1 - progress(travel, 0.9, 0.99);
  if (scene === SCENE.broadcast) at.opacity = travel ? progress(travel, 0.02, 0.12) : 0;

  const paying = scene === SCENE.deposit && resting && money < 1;
  const pop = paying ? arc(progress(money, 0.88, 1)) * 0.05 : 0;
  const lift = scene === SCENE.hero ? mix("lift" in start ? (start.lift as number) : 0, 0.6, ease(travel)) : 0.5 + 0.35 * height;
  const scale = at.scale * (1 + pop);
  refs.token.style.transform =
    `translate3d(${at.x}px,${at.y}px,${at.z}px) rotateX(${at.rotateX}deg) rotateY(${at.rotateY}deg) rotateZ(${at.rotateZ}deg) scale(${scale})`;
  show(refs.token, hero.flight > 0 || position.scene > 0 ? at.opacity : 0);

  paintShape(frame, at.width, lift);
  paintContent(frame, at.width, e, money);
  if (paying && money > 0) paintCoin(frame, at, scale, money);
  else show(refs.coin, 0);
}

function placeAt(frame: Frame, scene: number): Placement {
  const { view, measures, appointment } = frame;
  const { unit, mobile, poses } = view;
  const still = (name: TrackName) => poses.tracks[name].at[scene]!;
  switch (scene) {
    case SCENE.hero: {
      const chat = { ...measures.sent, y: measures.sent.y + measures.chatTail - frame.hero.chat };
      const slot = { ...measures.slot, y: measures.slot.y + calendarRow(frame) * 32 };
      const phone = (!frame.travel && frame.poses.phone) || still("phone");
      return heroFlight({ pose: phone, box: chat }, { pose: still("calendar"), box: slot }, frame.hero, view);
    }
    case SCENE.deposit:
      return mobile ? free([-4, -42, 170, 6, -9, -3, 0.43], 740, unit) : free([236, 206, 190, 8, -17, -4, 1.02], 735, unit);
    case SCENE.payments: {
      // El plano está inclinado: lo que se levanta se ve más arriba. Se compensa para no tapar "Hoy".
      const { payment } = measures;
      const row = { ...payment, y: payment.y + (mobile ? 3 : 7), width: payment.width + 14 };
      return dockRow(still("payments"), row, 0.94, 10, unit);
    }
    case SCENE.directory:
      return dockRow(still("directory"), measures.directory, 1.08, 18, unit);
    case SCENE.record: {
      const { record } = measures;
      const scale = (record.height / 100) * 1.04;
      return dock(still("record"), record, { scale, width: record.width / scale, lift: 16, unit });
    }
    case SCENE.plan:
      return mobile ? free([-24, -122, 150, 14, 0, -6, 0.44], 540, unit) : free([-330, 40, 120, 30, 0, -17, 0.68], 560, unit);
    case SCENE.templates:
      return mobile ? free([-46, -64, 190, 6, 8, -3, 0.48], 560, unit) : free([-330, 322, 250, 4, -6, -4, 0.7], 560, unit);
    case SCENE.designs: {
      // Se apoya en la hoja del PDF, donde va el nombre.
      const { sheet } = measures;
      const scale = sheet.height / 100;
      return dock(still("sheet"), sheet, { scale, width: sheet.width / scale, lift: 14, unit });
    }
    case SCENE.assistant: {
      const { answer } = measures;
      const row = { x: answer.x, y: answer.y + appointment.assistantRows[1] * measures.answerRow, width: answer.width + 20, height: answer.height - 8 };
      return dockRow(still("answer"), row, 1, 12, unit);
    }
    case SCENE.broadcast: {
      const scale = measures.joiner.height / 100;
      return dock(still("broadcast"), measures.joiner, { scale, width: 100, lift: 6, unit });
    }
    case SCENE.themes: {
      // Vuelve al turno que abrió la película.
      const slot = { ...measures.slot, y: measures.slot.y + calendarRow(frame) * 32 };
      const scale = (slot.height / 100) * 1.12;
      return dock(still("calendar"), slot, { scale, width: (slot.width / scale) * 1.02, lift: 10, unit });
    }
    default:
      return mobile ? free([-4, 262, 240, 6, 6, -3, 0.44], 560, unit) : free([-10, 332, 270, 6, 4, -2, 0.86], 570, unit);
  }
}

/** Se estira por el medio: las puntas redondas nunca se deforman. */
function paintShape({ refs }: Frame, width: number, lift: number): void {
  refs.capLeft.style.transform = `translateX(${-width / 2}px)`;
  refs.capRight.style.transform = `translateX(${width / 2}px)`;
  refs.capMiddle.style.transform = `scaleX(${Math.max(0.01, (width - 98) / 100)})`;
  refs.tokenShadow.style.transform = `translate3d(0,${34 + lift * 26}px,-1px) scaleX(${(width - 40) / 100})`;
  refs.tokenShadow.style.opacity = `${lift * 0.5}`;
}

function paintContent(frame: Frame, width: number, e: number, money: number): void {
  const { refs, scene, travel, hero } = frame;
  const inHero = scene === SCENE.hero;
  const number = inHero ? (1 - progress(hero.flight, 0.12, 0.36)) * (1 - travel) : 0;
  const avatar = inHero ? e : 1;
  const compacts = scene >= SCENE.assistant;
  const label = compacts ? compactLabel(width) : 1;
  const name = compacts ? compactName(width) : 1;

  refs.tokenNumber.style.opacity = `${number}`;
  refs.tokenLead.style.opacity = `${1 - number}`;
  refs.tokenLead.style.transform = `translateX(${-width / 2 + mix(46, 51, avatar)}px) scale(${mix(0.36, 1, avatar)})`;
  refs.tokenAvatar.style.opacity = `${avatar}`;
  refs.tokenDot.style.opacity = `${1 - avatar}`;
  refs.tokenName.style.opacity = `${(inHero ? Math.max(progress(hero.flight, 0.3, 0.55), travel) : 1) * name}`;
  refs.tokenName.style.transform = `translateX(${-width / 2 + mix(72, 106, avatar)}px)`;
  const opacities = tokenLabels({ scene, travel, money, flight: hero.flight });
  refs.tokenLabels.forEach((el, i) => {
    const opacity = opacities[i]! * label;
    el.style.opacity = `${opacity}`;
    if (opacity) el.style.transform = `translateX(${width / 2 - 34}px)`;
  });
}

/** La plata sale del link de pago y entra en el turno. */
function paintCoin(frame: Frame, token: Placement, tokenScale: number, money: number): void {
  const { refs, measures, view, poses } = frame;
  const { unit, mobile } = view;
  if (!poses.phone) return;
  const from = dock(poses.phone, measures.link, { scale: 1, width: 0, lift: 30, unit });
  const e = ease(money);
  const height = arc(e);
  const x = mix(from.x, token.x + (token.width / 2 - 170) * tokenScale, e);
  const y = mix(from.y, token.y, e) - height * 40 * unit;
  const z = mix(from.z, token.z + 40 * unit, e) + 80 * unit * height;
  const scale = mix(0.6, mobile ? 0.7 : 1.3, arc(clamp(e * 1.1))) * unit * (mobile ? 0.72 : 1);
  refs.coin.style.transform = `translate3d(${x}px,${y}px,${z}px) rotateY(${mix(20, -16, e)}deg) rotateZ(${mix(-4, -5, e)}deg) scale(${scale})`;
  show(refs.coin, progress(money, 0, 0.12) * (1 - progress(money, 0.9, 1)));
}
