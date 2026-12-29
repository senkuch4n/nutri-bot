import { describe, expect, it } from "vitest";
import { composerPose, composerWidths, isSheet, type ComposerPose, type ComposerSizes, type ComposerView } from "./recipe-composer-frame";

const desk = (width: number, height: number): ComposerView => ({ width, height, phone: false, keyboard: 0 });
const phone = (keyboard = 0): ComposerView => ({ width: 390, height: 844, phone: true, keyboard });
const sizes = (more: Partial<ComposerSizes> = {}): ComposerSizes => ({ name: 40, pill: 114, list: 0, side: 400, ...more });
const BUTTON = { x: 1200, y: 40, width: 145, height: 36, text: 40 };
const SCREENS = [desk(1470, 860), desk(1280, 720), desk(1024, 768), desk(768, 1024)];

/** Pantallas bajas: un celular acostado o una ventana aplastada. */
const LOW = [desk(667, 375), desk(735, 430), desk(844, 390), desk(1280, 480)];

const inside = (p: ComposerPose, v: ComposerView) => p.x >= 0 && p.y >= 0 && p.x + p.w <= v.width && p.y + p.h <= v.height;

describe("la tarjeta que pregunta", () => {
  it("tiene los márgenes iguales, y la píldora, la pregunta y el campo empiezan en el mismo lugar", () => {
    const p = composerPose("card", desk(1470, 860), sizes(), null);
    expect(p.kx).toBe(p.pad);
    expect(p.ky).toBe(p.pad);
    // El texto del campo tiene 16 px de margen propio (ingredient-search.tsx).
    expect(p.fx + 16).toBe(p.pad);
    expect(p.h - (p.fy + p.fh)).toBe(p.fx);
    // Esquinas concéntricas: la del campo es de 16.
    expect(p.r - p.fx).toBe(16);
  });

  it("crece hacia abajo con el nombre y con los alimentos, sin mover la pregunta", () => {
    const v = desk(1470, 860);
    const [one, two, list] = [sizes(), sizes({ name: 80 }), sizes({ list: 228 })].map((s) => composerPose("card", v, s, null));
    expect(two!.h - one!.h).toBe(40);
    expect(list!.fh - one!.fh).toBe(228);
    for (const p of [two!, list!]) expect([p.x, p.y, p.ny]).toEqual([one!.x, one!.y, one!.ny]);
  });

  it("nace exactamente sobre el botón, y sin botón aparece en su lugar", () => {
    const p = composerPose("button", desk(1470, 860), sizes(), BUTTON);
    expect([p.x, p.y, p.w, p.h, p.r]).toEqual([1200, 40, 145, 36, 18]);
    expect([p.kx, p.ky, p.kw, p.kh, p.kt, p.ink]).toEqual([0, 0, 145, 36, 40, 1]);
    const alone = composerPose("button", desk(1470, 860), sizes(), null);
    expect(alone).toEqual({ ...composerPose("card", desk(1470, 860), sizes(), null), dim: 0, seen: 0 });
  });
});

describe("con el lado blanco afuera", () => {
  it.each(SCREENS)("entra en $width × $height, con cualquier contenido", (v) => {
    for (const side of [0, 640, 4000]) {
      const p = composerPose("full", v, sizes({ side }), null);
      expect(inside(p, v)).toBe(true);
      // La tarjeta verde queda adentro, con el mismo margen de los tres lados.
      expect([p.px, p.py, p.h - p.ph - p.py]).toEqual([12, 12, 12]);
      const { green, side: white } = composerWidths(v);
      expect(p.pw).toBe(green);
      expect(p.px + p.pw + white).toBe(p.w);
    }
  });

  it("mide lo que su contenido, entre un mínimo y un máximo", () => {
    const h = (side: number) => composerPose("full", desk(1470, 860), sizes({ side }), null).h;
    expect(h(100)).toBe(h(500));
    expect(h(650)).toBe(650);
    expect(h(4000)).toBe(h(5000));
  });

  it("en pantallas anchas la tarjeta verde no cambia de ancho ni el nombre de tamaño", () => {
    const v = desk(1470, 860);
    const [card, full] = [composerPose("card", v, sizes(), null), composerPose("full", v, sizes(), null)];
    expect([full.pw, full.nk, full.ny, full.kx, full.ky]).toEqual([card.pw, card.nk, card.ny, card.kx, card.ky]);
  });
});

describe("en pantallas bajas", () => {
  it.each(LOW)("$width × $height: todo entra, y el lado blanco tiene lugar", (v) => {
    const full = composerPose("full", v, sizes({ side: 900 }), null);
    expect(inside(full, v)).toBe(true);
    expect(composerWidths(v).side).toBeGreaterThan(360);
    // Lo de abajo del nombre: el número y las barras.
    expect(full.ph - full.ft).toBeGreaterThan(170);
  });

  it.each(LOW)("$width × $height: los primeros alimentos entran en la tarjeta", (v) => {
    for (const name of [40, 80]) {
      const p = composerPose("card", v, sizes({ name, list: 228 }), null);
      expect(inside(p, v)).toBe(true);
      // Un alimento y medio a la vista: se entiende que hay más.
      expect(p.lr).toBeGreaterThan(66);
      expect(p.fy + p.fh).toBeLessThanOrEqual(p.h - 12);
    }
  });
});

describe("hoja o diálogo", () => {
  it.each([
    [390, 844, true],
    [320, 568, true],
    // Con el teclado, algunos navegadores achican la ventana: sigue siendo una hoja.
    [390, 420, true],
    [767, 1024, true],
    [768, 1024, false],
    // Acostado sobra ancho y falta alto.
    [844, 390, false],
    [667, 375, false],
    [735, 430, false],
    [1470, 860, false],
  ])("%d × %d", (width, height, sheet) => {
    expect(isSheet({ width, height })).toBe(sheet);
  });
});

describe("en el celular", () => {
  it("nace de abajo de la pantalla y se va por ahí, con el tamaño que tiene", () => {
    for (const step of ["card", "full"] as const) {
      const at = composerPose(step, phone(), sizes(), null);
      expect(at.y + at.h).toBe(844);
      expect(at.rb).toBe(0);
    }
    const out = composerPose("button", phone(), sizes(), BUTTON);
    expect([out.y, out.dim, out.on]).toEqual([844, 0, 1]);
  });

  it("con el teclado los alimentos no se salen por arriba", () => {
    const p = composerPose("card", { ...phone(336), height: 568 }, sizes({ list: 228 }), null);
    expect(p.y).toBeGreaterThanOrEqual(0);
    expect(p.y + p.h).toBe(568 - 336);
  });

  it("la hoja usa todo el ancho y sube con lo que tiene", () => {
    const [card, list, full] = [composerPose("card", phone(), sizes(), null), composerPose("card", phone(), sizes({ list: 228 }), null), composerPose("full", phone(), sizes(), null)];
    expect([card.w, full.w]).toEqual([390, 390]);
    expect(list.h - card.h).toBe(228);
    expect(full.h).toBeGreaterThan(list.h);
  });

  it("con el teclado se achica y el verde deja solo el nombre", () => {
    const [open, typing] = [composerPose("full", phone(), sizes(), null), composerPose("full", phone(336), sizes(), null)];
    expect(open.h - typing.h).toBe(336);
    expect(typing.ph).toBeLessThan(open.ph);
    expect(typing.ph).toBeGreaterThan(typing.ny + 40 * typing.nk);
  });
});
