import { describe, expect, it } from "vitest";
import { choose, confirm, reject, save, type Choices } from "./food-choices";

const NONE: Choices = new Map();
const shown = (choices: Choices, saved: boolean) => choices.get("a")?.on ?? saved;

describe("prender y apagar un alimento", () => {
  it("si falla, vuelve a lo guardado", () => {
    const off = choose(NONE, "a", false, 1);
    expect(shown(off, true)).toBe(false);
    expect(shown(reject(off, "a", 1), true)).toBe(true);
  });

  it("una falla vieja no borra lo que se eligió después", () => {
    // Apagar (falla), prender, apagar: mientras se guarda lo último, sigue apagado.
    const last = choose(choose(choose(NONE, "a", false, 1), "a", true, 2), "a", false, 3);
    expect(shown(reject(last, "a", 1), true)).toBe(false);
    expect(shown(reject(last, "a", 3), true)).toBe(true);
  });

  it("una página vieja que coincide tampoco: lo último todavía no se guardó", () => {
    const last = choose(choose(choose(NONE, "a", false, 1), "a", true, 2), "a", false, 3);
    const afterFirst = confirm(save(last, "a", 1), [{ id: "a", active: false }]);
    // Llega la página de "prender": lo elegido sigue siendo apagado.
    expect(shown(afterFirst, true)).toBe(false);
  });

  it("guardado y confirmado por la página, manda la página", () => {
    const off = save(choose(NONE, "a", false, 1), "a", 1);
    expect(confirm(off, [{ id: "a", active: true }])).toBe(off);
    expect(confirm(off, [{ id: "a", active: false }]).size).toBe(0);
  });
});
