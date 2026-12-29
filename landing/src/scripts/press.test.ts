import { afterEach, describe, expect, it, vi } from "vitest";
import { acceptsClick, isTap, onPress } from "./press.ts";

const tap = { pointerType: "touch", farthest: 3, inside: true, scrolled: 0 };

describe("un toque que empezó en un horario", () => {
  it("elige aunque el botón se haya corrido de abajo del dedo", () => {
    expect(isTap(tap)).toBe(true);
    expect(isTap({ ...tap, inside: false })).toBe(true);
  });

  it("no elige si el dedo se fue, aunque después vuelva", () => {
    expect(isTap({ ...tap, farthest: 14, inside: false })).toBe(false);
    expect(isTap({ ...tap, farthest: 14, inside: true })).toBe(false);
  });

  it("no elige si la página se movió con el dedo apoyado", () => {
    expect(isTap({ ...tap, scrolled: 12 })).toBe(false);
    expect(isTap({ ...tap, scrolled: -12 })).toBe(false);
    expect(isTap({ ...tap, scrolled: 1 })).toBe(true);
  });

  it("con mouse vale soltar en el mismo botón, como siempre, o casi sin haberse movido", () => {
    const mouse = { ...tap, pointerType: "mouse" };
    expect(isTap({ ...mouse, farthest: 30, inside: true })).toBe(true);
    expect(isTap({ ...mouse, farthest: 3, inside: false })).toBe(true);
    expect(isTap({ ...mouse, farthest: 30, inside: false })).toBe(false);
  });
});

describe("el clic que manda el navegador después", () => {
  it("se ignora si el toque ya se resolvió: nunca elige dos veces", () => {
    expect(acceptsClick({ detail: 1, sincePress: 5 })).toBe(false);
    expect(acceptsClick({ detail: 1, sincePress: 350 })).toBe(false);
  });

  it("vale si viene del teclado o de una ayuda técnica, que no aprietan con puntero", () => {
    expect(acceptsClick({ detail: 0, sincePress: 5 })).toBe(true);
    expect(acceptsClick({ detail: 1, sincePress: Infinity })).toBe(true);
    expect(acceptsClick({ detail: 1, sincePress: 2_000 })).toBe(true);
  });
});

describe("con más de un dedo", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** Una página mínima: la ventana y un botón, sin navegador. */
  function page() {
    const [view, button] = [new EventTarget(), new EventTarget()];
    vi.stubGlobal("addEventListener", view.addEventListener.bind(view));
    vi.stubGlobal("scrollY", 0);
    vi.stubGlobal("document", { elementFromPoint: () => null });
    const chosen: number[] = [];
    onPress([Object.assign(button, { contains: () => true }) as unknown as HTMLButtonElement], (index) => chosen.push(index));
    const send = (type: string, pointerId: number, onButton: boolean) => {
      const init = { pointerId, isPrimary: pointerId === 1, pointerType: "touch", button: 0, ctrlKey: false, clientX: 10, clientY: 10 };
      const event = () => Object.assign(new Event(type), init);
      if (onButton) button.dispatchEvent(event());
      view.dispatchEvent(event());
    };
    return { chosen, send };
  }

  it("un toque solo elige una vez", () => {
    const { chosen, send } = page();
    send("pointerdown", 1, true);
    send("pointerup", 1, true);
    expect(chosen).toEqual([0]);
  });

  it.each([
    ["en otro lado de la página", false],
    ["en el mismo botón", true],
  ])("un segundo dedo %s cancela el toque, y el siguiente vuelve a elegir", (_, onButton) => {
    const { chosen, send } = page();
    send("pointerdown", 1, true);
    send("pointerdown", 2, onButton);
    send("pointerup", 2, onButton);
    send("pointerup", 1, true);
    expect(chosen).toEqual([]);
    send("pointerdown", 1, true);
    send("pointerup", 1, true);
    expect(chosen).toEqual([0]);
  });
});
