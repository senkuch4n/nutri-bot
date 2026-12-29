import type { Box } from "../geometry.ts";
import type { TrackName } from "../poses/types.ts";

/** Los elementos que la película mueve. Se buscan por `data-part`, nunca por clase de estilo. */
export function collectRefs(root: HTMLElement) {
  const all = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-part="${name}"]`)];
  const one = (name: string) => {
    const el = all(name)[0];
    if (!el) throw new Error(`Falta data-part="${name}" en el escenario`);
    return el;
  };
  const canvas = root.querySelector("canvas");
  const timer = root.querySelector<SVGCircleElement>("[data-undo-ring]");
  if (!canvas || !timer) throw new Error("Falta la esfera o el reloj de deshacer en el escenario");

  return {
    root,
    objects: {
      calendar: one("calendar"),
      phone: one("phone"),
      payments: one("payments"),
      directory: one("directory"),
      record: one("record"),
      plan: one("plan"),
      templates: one("templates"),
      designer: one("designer"),
      sheet: one("sheet"),
      orb: one("orb"),
      answer: one("answer"),
      broadcast: one("broadcast"),
    },
    // celular
    screens: [one("screen-chat"), one("screen-deposit"), one("screen-portal")],
    glass: one("glass"),
    messages: one("messages"),
    sent: one("sent"),
    paymentLink: one("payment-link"),
    paidMessage: one("paid-message"),
    planScroll: one("plan-scroll"),
    slotButtons: [...root.querySelectorAll<HTMLButtonElement>("[data-slot-index]")],
    // agenda
    slotRow: one("slot-row"),
    booked: [one("booked-morning"), one("booked-afternoon")],
    newEvent: one("new-event"),
    glow: one("glow"),
    // pagos, pacientes, ficha, plan
    paymentRow: one("payment-row"),
    totalBefore: one("total-before"),
    totalAfter: one("total-after"),
    directoryRow: one("directory-row"),
    recordHeader: one("record-header"),
    weightCurve: one("weight-curve"),
    weightDots: all("weight-dot"),
    meals: all("meal").map((el) => ({
      el,
      shadow: el.firstElementChild as HTMLElement,
      sheet: el.lastElementChild as HTMLElement,
      foods: [...el.querySelectorAll<HTMLElement>("li")],
    })),
    // diseños de PDF
    designPieces: all("design-piece"),
    sheetHeader: one("sheet-header"),
    // asistente
    aurora: one("aurora"),
    orb: one("orb-body"),
    orbDeep: one("orb-deep"),
    orbLime: one("orb-lime"),
    canvas,
    answerRows: [one("answer-morning"), one("answer-new"), one("answer-afternoon")],
    firstTime: one("first-time"),
    firstPatient: one("first-patient"),
    // aviso
    joiner: one("joiner"),
    titles: all("broadcast-title"),
    reviewActions: one("review-actions"),
    undoAction: one("undo-action"),
    undoSeconds: one("undo-seconds"),
    undoRing: timer,
    checks: all("recipient-check"),
    recipients: all("recipient"),
    received: all("received"),
    flyers: all("flyer"),
    // píldora y moneda
    token: one("token"),
    coin: one("coin"),
    capLeft: one("cap-left"),
    capRight: one("cap-right"),
    capMiddle: one("cap-middle"),
    tokenShadow: one("token-shadow"),
    tokenNumber: one("token-number"),
    tokenLead: one("token-lead"),
    tokenDot: one("token-dot"),
    tokenAvatar: one("token-avatar"),
    tokenName: one("token-name"),
    tokenLabels: all("token-label"),
    times: [...root.querySelectorAll<HTMLElement>("[data-time]")],
    numbers: [...root.querySelectorAll<HTMLElement>("[data-number]")],
  };
}

export type Refs = ReturnType<typeof collectRefs>;

/** Centro de `el` medido desde el centro de `ancestor`, sin contar transformaciones. */
function boxWithin(el: HTMLElement, ancestor: HTMLElement): Box {
  let x = 0;
  let y = 0;
  let node: HTMLElement | null = el;
  while (node && node !== ancestor) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return {
    x: x + el.offsetWidth / 2 - ancestor.offsetWidth / 2,
    y: y + el.offsetHeight / 2 - ancestor.offsetHeight / 2,
    width: el.offsetWidth,
    height: el.offsetHeight,
  };
}

/** Las medidas que dependen del tamaño de la pantalla. Se leen una vez por cambio de tamaño. */
export function measure(refs: Refs) {
  const { objects } = refs;
  const sizeOf = ({ offsetWidth: width, offsetHeight: height }: HTMLElement) => ({ width, height });
  return {
    sizes: Object.fromEntries(Object.entries(objects).map(([name, el]) => [name, sizeOf(el)])) as Record<TrackName, ReturnType<typeof sizeOf>>,
    recipient: sizeOf(refs.recipients[0]!),
    chatTail: refs.messages.offsetHeight - refs.sent.offsetTop,
    chatStep: refs.sent.offsetHeight + 13,
    answerRow: refs.answerRows[1]!.offsetHeight,
    sent: boxWithin(refs.sent, objects.phone),
    slot: boxWithin(refs.slotRow, objects.calendar),
    link: boxWithin(refs.paymentLink, objects.phone),
    payment: boxWithin(refs.paymentRow, objects.payments),
    directory: boxWithin(refs.directoryRow, objects.directory),
    record: boxWithin(refs.recordHeader, objects.record),
    sheet: boxWithin(refs.sheetHeader, objects.sheet),
    answer: boxWithin(refs.answerRows[1]!, objects.answer),
    dispatch: boxWithin(refs.reviewActions, objects.broadcast),
    joiner: boxWithin(refs.joiner, objects.broadcast),
    inboxes: refs.received.map((message, i) => boxWithin(message, refs.recipients[i]!)),
  };
}

export type Measures = ReturnType<typeof measure>;
