import { describe, expect, it } from "vitest";
import { StatementPainter } from "./paint-statement.ts";

/** Lo mínimo de un elemento que usa el pintor, sin navegador. */
class FakeElement {
  readonly attributes = new Set<string>();
  readonly properties = new Map<string, string>();
  readonly style: Record<string, unknown> = {
    opacity: "",
    filter: "",
    transform: "",
    setProperty: (name: string, value: string) => this.properties.set(name, value),
    removeProperty: (name: string) => this.properties.delete(name),
  };
  constructor(private readonly words: FakeElement[] = []) {}
  querySelectorAll() {
    return this.words;
  }
  setAttribute(name: string) {
    this.attributes.add(name);
  }
  removeAttribute(name: string) {
    this.attributes.delete(name);
    if (name === "style") this.properties.clear();
  }
  toggleAttribute(name: string, on: boolean) {
    if (on) this.attributes.add(name);
    else this.attributes.delete(name);
  }
}

function setup() {
  const words = Array.from({ length: 6 }, () => new FakeElement());
  const copy = new FakeElement(words);
  const painter = new StatementPainter(copy as unknown as HTMLElement);
  return { words, copy, painter };
}

describe("el pintor de los textos", () => {
  it("en reposo no deja nada puesto: ni filtro, ni variables, ni marcas de movimiento", () => {
    const { words, copy, painter } = setup();
    painter.paint(-0.3);
    expect(words.some((word) => word.attributes.has("data-moving") && word.properties.size > 0)).toBe(true);
    painter.paint(0);
    for (const word of words) {
      expect(word.properties.size).toBe(0);
      expect(word.attributes.size).toBe(0);
    }
    expect([copy.style.opacity, copy.style.filter, copy.style.transform]).toEqual(["", "", ""]);
  });

  it("respeta el estilo propio de la palabra: su lugar en el degradé del acento", () => {
    const { words, painter } = setup();
    for (const word of words) word.properties.set("--at", "40%");
    for (const distance of [-0.8, -0.3, 0]) painter.paint(distance);
    for (const word of words) expect([...word.properties]).toEqual([["--at", "40%"]]);
  });

  it("al volver de la salida, el texto entero queda limpio", () => {
    const { copy, painter } = setup();
    painter.paint(0.1);
    expect(copy.style.filter).toMatch(/^blur/);
    painter.paint(0);
    expect([copy.style.opacity, copy.style.filter, copy.style.transform]).toEqual(["", "", ""]);
  });

  it("el degradé vivo corre con el texto a la vista y se detiene fuera de la escena", () => {
    const { copy, painter } = setup();
    for (const [distance, awake] of [[-0.8, false], [-0.3, true], [0, true], [0.3, false], [3, false]] as const) {
      painter.paint(distance);
      expect(copy.attributes.has("data-awake")).toBe(awake);
    }
  });

  it("fuera de la escena las palabras esperan apagadas, sin filtro", () => {
    const { words, copy, painter } = setup();
    painter.paint(-0.8);
    expect(copy.style.opacity).toBe("0");
    for (const word of words) expect([...word.attributes]).toEqual(["data-dark"]);
  });
});
