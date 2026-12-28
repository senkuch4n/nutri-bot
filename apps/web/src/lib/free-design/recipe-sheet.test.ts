import { describe, expect, it } from "vitest";
import { FREE_LIMITS, FREE_PAGE, freeDesignSchema, type FreeBackground, type FreeElement } from "@nutri-bot/core/document-design";
import { recipeSheet, type SheetRecipe } from "./recipe-sheet";

const PAPER: FreeBackground = { color: "#EDE5D8", texture: "paper", assetId: null };
const PHOTO = { id: "ckasset0000000000000000a", width: 1200, height: 900 };
const measure = (text: string, size: number, bold: boolean) => text.length * size * (bold ? 0.58 : 0.53);
const ROLLS: SheetRecipe = {
  name: "Rollos de acelga con pechuga de pollo",
  yieldPortions: 4,
  portionHousehold: "2 rollos",
  ingredients: [
    { name: "Acelga", household: "3 hojas", grams: 90, noQuantity: false },
    { name: "Choclo 🌽", household: "⅓ taza", grams: null, noQuantity: false },
    { name: "Sal", household: null, grams: null, noQuantity: true },
  ],
  preparation: "1. Lavar las acelgas.\n2) Asar las pechugas.\n\nEnrollar.",
  tips: null,
  sourceName: "Nutriarte",
  photoCredit: "Ana",
};
const many = (n: number, line: string) => Array.from({ length: n }, (_, i) => `${line} ${i + 1}.`);

function sheet(over: Partial<SheetRecipe> = {}, photo: typeof PHOTO | null = PHOTO, background = PAPER) {
  let n = 0;
  const pages = recipeSheet({ ...ROLLS, ...over }, photo, background, measure, () => `elemento-${++n}`);
  // Siempre algo que se puede guardar y que no se sale de la hoja.
  const doc = { schemaVersion: 1, kind: "FREE", pages: pages.map((elements, i) => ({ id: `hoja-prueba-${i}`, background, elements })) };
  expect(freeDesignSchema.safeParse(doc).error).toBeUndefined();
  for (const el of pages.flat()) {
    expect(el.y + el.h).toBeLessThanOrEqual(FREE_PAGE.height);
    expect(el.x).toBeGreaterThanOrEqual(0);
    expect(el.x + el.w).toBeLessThanOrEqual(FREE_PAGE.width);
  }
  return pages;
}
const texts = (els: readonly FreeElement[]) => els.flatMap((el) => (el.type === "text" ? [el] : []));
const values = (els: readonly FreeElement[]) => texts(els).map(({ text }) => text);

describe("recipeSheet", () => {
  it("título, porciones, ingredientes, pasos, foto y fuente, cada uno en su elemento", () => {
    const [page, ...rest] = sheet();
    expect(rest).toEqual([]);
    expect(values(page!)).toEqual([
      "Rollos de acelga con pechuga de pollo",
      "Rinde 4 porciones · 2 rollos por porción",
      "Ingredientes",
      "Acelga: 3\u00A0hojas (90\u00A0g)\nChoclo: 1/3\u00A0taza\nSal: a gusto",
      "Preparación",
      "Lavar las acelgas.\nAsar las pechugas.\nEnrollar.",
      "Fuente: Nutriarte · Foto: Ana",
    ]);
    expect(texts(page!).map(({ list }) => list)).toEqual(["none", "none", "none", "bullet", "none", "number", "none"]);
    expect(page!.filter((el) => el.type === "image")).toMatchObject([{ assetId: PHOTO.id }]);
  });

  it("cada papel se mueve con lo que tiene escrito; el título y la foto van sueltos", () => {
    const [page] = sheet();
    const group = (text: string) => texts(page!).find((el) => el.text.startsWith(text))!.group;
    expect(page!.filter((el) => el.group === group("Acelga")).map(({ type }) => type)).toEqual(["paper", "paper", "text", "text"]);
    expect(page!.filter((el) => el.group === group("Lavar")).map(({ type }) => type)).toEqual(["paper", "text", "text"]);
    expect([group("Rollos"), page!.find((el) => el.type === "image")!.group]).toEqual([undefined, undefined]);
  });

  it("sin foto, los ingredientes van al lado de los pasos y no se nombra la foto", () => {
    const [page] = sheet({}, null);
    const [note, lined] = page!.filter((el) => el.type === "paper" && el.paper !== "tape");
    expect(note!.x + note!.w).toBeLessThan(lined!.x);
    expect(page!.some((el) => el.type === "image")).toBe(false);
    expect(values(page!).at(-1)).toBe("Fuente: Nutriarte");
  });

  it("con más texto achica la letra antes de pasar a otra hoja", () => {
    const size = (steps: number) => {
      const pages = sheet({ preparation: many(steps, "Mezclar bien y dejar reposar").join("\n") });
      return [pages.length, texts(pages.flat()).find(({ list }) => list === "number")!.size];
    };
    expect(size(3)).toEqual([1, 15]);
    const [pages, small] = size(17);
    expect(pages).toBe(1);
    expect(small).toBeLessThan(15);
  });

  it("los pasos que no entran pasan enteros a otra hoja", () => {
    const steps = many(30, "Mezclar bien y dejar reposar");
    const pages = sheet({ preparation: steps.join("\n") });
    expect(pages).toHaveLength(2);
    expect(values(pages[1]!)).toEqual(["Preparación", steps.join("\n"), "Fuente: Nutriarte · Foto: Ana"]);
  });

  it("una receta larguísima se reparte sin perder nada, y la numeración sigue", () => {
    const steps = many(60, "Agregar la verdura picada de a poco, revolver siempre para el mismo lado y tapar");
    const ingredients = Array.from({ length: 100 }, (_, i) => ({ name: `Ingrediente ${i + 1}`, household: null, grams: 10, noQuantity: false }));
    const pages = sheet({ preparation: steps.join("\n"), ingredients, tips: "Se guarda en la heladera.\n" + "x".repeat(2000) });
    const all = values(pages.flat()).join("\n");
    for (const step of steps) expect(all).toContain(step);
    for (const { name } of ingredients) expect(all).toContain(`${name}: 10\u00A0g`);
    expect(all).toContain("\n60. ");
    expect(all.match(/x{2,}/g)!.join("")).toHaveLength(2000);
    expect(pages.length).toBeLessThanOrEqual(FREE_LIMITS.maxPages);
  });

  it("anda con lo mínimo", () => {
    const empty = { ingredients: [], preparation: null, sourceName: null, yieldPortions: null, portionHousehold: null };
    expect(values(sheet({ ...empty, name: "🥑" }, null)[0]!)).toEqual(["Receta"]);
    expect(sheet({ ...empty, photoCredit: null }, PHOTO)[0]!.map(({ type }) => type)).toEqual(["text", "image"]);
    expect(values(sheet({ ...empty, preparation: "Pelar." }, null)[0]!)).toEqual([ROLLS.name, "Preparación", "Pelar."]);
  });

  it("sobre una hoja oscura el título va claro, y lo escrito en los papeles no", () => {
    const [page] = sheet({}, PHOTO, { ...PAPER, color: "#1F3D2E" });
    expect(texts(page!).map(({ color }) => color === "#FFFFFF")).toEqual([true, true, false, false, false, false, true]);
  });
});
