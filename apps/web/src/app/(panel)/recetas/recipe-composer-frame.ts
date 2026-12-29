// Las medidas del modal de «Nueva receta». Empieza como una tarjeta verde que pregunta el nombre; con el primer ingrediente, el lado
// blanco sale de atrás de ella. Cada estado es una lista de números y todos viajan con el mismo resorte: así ningún borde se separa de
// otro. Puro, para poder testearlo.

/** Desde dónde nace, la pregunta sola, y con el lado blanco afuera. */
export type ComposerStep = "button" | "card" | "full";

export interface ComposerView {
  width: number;
  height: number;
  /** Hoja desde abajo. */
  phone: boolean;
  /** Lo que tapa el teclado del celular. */
  keyboard: number;
}

/** Lo que se mide en pantalla. */
export interface ComposerSizes {
  /** El nombre, con su letra sin escalar. */
  name: number;
  /** La píldora «Nueva receta», o el tipo elegido. */
  pill: number;
  /** Los alimentos que ofrece el campo de la tarjeta. */
  list: number;
  /** El lado blanco entero. */
  side: number;
}

/** El botón negro, y dónde empieza su texto. */
export interface ButtonBox {
  x: number;
  y: number;
  width: number;
  height: number;
  text: number;
}

/** El ancho con el que se escribe el nombre. En otro lugar se escala: nunca se vuelve a partir en renglones. */
export const NAME_WIDTH = 396;
/** Dos renglones del nombre: su lugar arriba del número (`nameSize` en recipe-composer-panel.tsx hace que siempre entre). */
const NAME_SLOT = NAME_WIDTH * 0.205;
const PILL = 32;
/** El ancho de la tarjeta: el mismo cuando sale el lado blanco. */
const CARD = 460;
/** Donde empieza el texto de la píldora. */
export const PILL_TEXT = 14;
export const FIELD = 56;
/** Entre la tarjeta verde y el borde de la blanca. */
export const INSET = 12;
/** Lo más bajo que queda con el lado blanco afuera: las barras todavía se leen. */
const LEAST = 580;
/** Con menos alto que esto se achican los márgenes: un celular acostado, una ventana aplastada. */
const LOW = 560;
const MOST = 760;
export const STRIP_FACTS = 60;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Una hoja desde abajo o un diálogo en el medio. Es la única cuenta: de acá salen las medidas y el armado (recipe-composer.tsx). Un
 * celular acostado es un diálogo: le sobra ancho y le falta alto.
 */
export const isSheet = ({ width, height }: Pick<ComposerView, "width" | "height">) => width < 768 && !(width > height && height < 480);

export const isLow = ({ height, phone }: Pick<ComposerView, "height" | "phone">) => !phone && height < LOW;

/** Los anchos con el lado blanco afuera. */
export function composerWidths(view: Pick<ComposerView, "width" | "height" | "phone">) {
  const { width, phone } = view;
  if (phone) return { full: width, green: width - 16, side: width };
  const full = Math.min(1120, width - (isLow(view) ? 24 : 48));
  const green = full >= 1040 ? CARD : full >= 900 ? 380 : full >= 700 ? 300 : 260;
  return { full, green, side: full - green - INSET };
}

const BASE = {
  x: 0, y: 0, w: 0, h: 0, r: 32,
  // Las esquinas de abajo: la hoja del celular llega hasta el borde.
  rb: 32,
  // La tarjeta verde, adentro.
  px: 0, py: 0, pw: 0, ph: 0, pr: 32,
  // La píldora; `ink`, cuánto tiene de botón negro.
  kx: 0, ky: 0, kw: 0, kh: PILL, kt: PILL_TEXT, ink: 0,
  // El margen, el nombre y su escala, y dónde empiezan el número y las barras.
  pad: 32, ny: 0, nk: 1, ft: 0,
  // El campo de la tarjeta.
  fx: 16, fy: 0, fh: FIELD,
  /** Hasta dónde puede abrirse la lista de alimentos en la tarjeta. */
  lr: 0,
  /** El alto con el que se acomoda lo de adentro: el que va a tener, también mientras crece. */
  ih: 0,
  // De 0 a 1: lo escrito, lo que es solo de la pregunta, y el lado blanco.
  on: 0, card: 0, side: 0,
  dim: 0.33,
  /** Sin un botón del que nacer, aparece con un fundido. */
  seen: 1,
};
export type ComposerPose = typeof BASE;
export type PoseKey = keyof ComposerPose;
export const POSE_KEYS = Object.keys(BASE) as PoseKey[];

export function composerPose(step: ComposerStep, view: ComposerView, sizes: ComposerSizes, button: ButtonBox | null): ComposerPose {
  const { width: vw, height: vh, phone } = view;
  if (phone) {
    // Entra desde abajo de la pantalla y sale por ahí.
    if (step === "button") return { ...phoneCard(view, sizes), y: vh, dim: 0 };
    return step === "full" ? phoneFull(view, sizes) : phoneCard(view, sizes);
  }
  const low = isLow(view);

  if (step === "full") {
    const { full: w, green: pw } = composerWidths(view);
    const pad = pw <= 260 ? 20 : low || pw < CARD ? 24 : 32;
    const nk = (pw - pad * 2) / NAME_WIDTH;
    const ny = pad + PILL + (low ? 10 : pw < CARD ? 16 : 24);
    const most = Math.min(MOST, vh - (low ? 24 : 48));
    const h = clamp(sizes.side, Math.min(LEAST, most), most);
    const ph = h - INSET * 2;
    return {
      ...BASE, x: (vw - w) / 2, y: (vh - h) / 2, w, h,
      px: INSET, py: INSET, pw, ph, pr: 20,
      kx: pad, ky: pad, kw: sizes.pill, pad, ny, nk, ft: ny + NAME_SLOT * nk,
      fy: ny + sizes.name * nk + 32, ih: h, on: 1, side: 1,
    };
  }

  const w = CARD;
  const edge = low ? 12 : 24;
  const pad = low ? 28 : BASE.pad;
  const fx = low ? 12 : BASE.fx;
  const ny = pad + PILL + (low ? 12 : 24);
  const gap = low ? 16 : 32;
  const alone = ny + 40 + gap + FIELD + fx;
  const fy = ny + sizes.name + gap;
  const lr = Math.max(0, vh - edge * 2 - fy - FIELD - fx);
  const fh = FIELD + Math.min(sizes.list, lr);
  const h = fy + fh + fx;
  const card = {
    ...BASE, x: (vw - w) / 2, w, h,
    // Apenas arriba del medio. Lo que crece, crece hacia abajo: la pregunta no se corre mientras se escribe.
    y: Math.max(edge, Math.min((vh - alone) * 0.44, vh - edge - h)),
    pw: w, ph: h, kx: pad, ky: pad, kw: sizes.pill, pad, ny, ft: ny + NAME_SLOT, fx, fy, fh, lr, ih: h, on: 1, card: 1,
  };
  if (step === "card") return card;
  if (!button) return { ...card, dim: 0, seen: 0 };
  const r = button.height / 2;
  return {
    ...card, x: button.x, y: button.y, w: button.width, h: button.height, r, rb: r,
    pw: button.width, ph: button.height, pr: r,
    kx: 0, ky: 0, kw: button.width, kh: button.height, kt: button.text, ink: 1, on: 0, card: 0, dim: 0,
  };
}

/** En el celular el ancho no cambia: el lado blanco sale hacia abajo. */
function phoneCard({ width: w, height: vh, keyboard }: ComposerView, sizes: ComposerSizes): ComposerPose {
  const pad = 24;
  const nk = Math.min(1.1, (w - pad * 2) / NAME_WIDTH);
  const ny = pad + PILL + 20;
  const fy = ny + sizes.name * nk + 24;
  const room = vh - keyboard;
  const lr = Math.max(0, room - 12 - fy - FIELD - 32);
  const fh = FIELD + Math.min(sizes.list, lr);
  const h = fy + fh + 32;
  return { ...BASE, y: room - h, w, h, rb: 0, lr, dim: 1, pw: w, ph: h, pr: 28, r: 28, kx: pad, ky: pad, kw: sizes.pill, pad, ny, nk, ft: ny + sizes.name * nk, fx: 12, fy, fh, ih: h, on: 1, card: 1 };
}

function phoneFull({ width: w, height: vh, keyboard }: ComposerView, sizes: ComposerSizes): ComposerPose {
  const pad = 16;
  const nk = 0.7;
  const ny = pad + PILL + 12;
  const h = vh * 0.9 - keyboard;
  const ft = ny + sizes.name * nk + 10;
  // Con el teclado abierto queda el nombre: el lugar es para lo que se escribe.
  const ph = keyboard > 0 ? ft : ft + STRIP_FACTS + pad;
  return { ...BASE, y: vh - keyboard - h, w, h, r: 28, rb: 0, dim: 1, px: 8, py: 8, pw: w - 16, ph, pr: 20, kx: pad, ky: pad, kw: sizes.pill, pad, ny, nk, ft, fx: 12, fy: ft, ih: h, on: 1, side: 1 };
}
