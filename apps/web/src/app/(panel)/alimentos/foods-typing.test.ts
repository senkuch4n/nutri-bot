import { describe, expect, it } from "vitest";
import { typingInto, type TypedKey } from "./foods-typing";

const press = (key: string, extra: Partial<TypedKey> = {}): TypedKey => ({
  key,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  isComposing: false,
  keyCode: 65,
  defaultPrevented: false,
  ...extra,
});
const el = (tagName: string, extra: { type?: string; isContentEditable?: boolean } = {}) => ({ tagName, isContentEditable: false, ...extra });
const BODY = el("BODY");

describe("escribir sin tocar el buscador", () => {
  it("una letra, un número o una eñe van al buscador con todo lo escrito", () => {
    for (const key of ["a", "Ñ", "ñ", "á", "7", "%"]) expect(typingInto(press(key), BODY, false)).toBe("write");
  });

  it("también con el foco en un enlace, un botón, un interruptor o la barra de la porción", () => {
    for (const at of [el("A"), el("BUTTON"), el("H1"), el("INPUT", { type: "range" }), el("INPUT", { type: "checkbox" }), null])
      expect(typingInto(press("a"), at, false)).toBe("write");
  });

  it("la barra lleva al buscador sin escribirse", () => {
    expect(typingInto(press("/"), BODY, false)).toBe("focus");
  });

  it("el espacio y las teclas que no escriben siguen siendo de lo que tiene el foco", () => {
    for (const key of [" ", "Enter", "Tab", "Escape", "ArrowDown", "Home", "Backspace", "F5", "Shift", "Dead", "Unidentified"])
      expect(typingInto(press(key), el("BUTTON"), false)).toBeNull();
  });

  it("un atajo no es escribir", () => {
    for (const mod of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(typingInto(press("f", mod), BODY, false)).toBeNull();
      expect(typingInto(press("/", mod), BODY, false)).toBeNull();
    }
  });

  it("mientras se compone un carácter no se mete", () => {
    expect(typingInto(press("a", { isComposing: true }), BODY, false)).toBeNull();
    expect(typingInto(press("a", { keyCode: 229 }), BODY, false)).toBeNull();
  });

  it("donde ya se escribe, o si otro respondió a la tecla, no hace nada", () => {
    for (const at of [el("INPUT", { type: "search" }), el("INPUT", { type: "text" }), el("INPUT"), el("TEXTAREA"), el("SELECT"), el("DIV", { isContentEditable: true })]) {
      expect(typingInto(press("a"), at, false)).toBeNull();
      expect(typingInto(press("/"), at, false)).toBeNull();
    }
    expect(typingInto(press("a", { defaultPrevented: true }), BODY, false)).toBeNull();
  });

  it("con un diálogo o un menú abierto, tampoco", () => {
    expect(typingInto(press("a"), BODY, true)).toBeNull();
    expect(typingInto(press("/"), BODY, true)).toBeNull();
  });
});
