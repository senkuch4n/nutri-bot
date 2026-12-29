import { expect, it } from "vitest";
import { isKeyboardMove } from "./focus-ring";

const press = (key: string, held: Partial<Record<"metaKey" | "ctrlKey" | "altKey", boolean>> = {}) =>
  isKeyboardMove({ key, metaKey: false, ctrlKey: false, altKey: false, ...held });

it("cuentan las teclas con las que se recorre o se aprieta", () => {
  for (const key of ["Tab", "Enter", " ", "Escape", "ArrowDown", "ArrowLeft", "Home", "End"]) expect(press(key), key).toBe(true);
});
it("no cuentan los modificadores solos, los atajos ni escribir", () => {
  for (const key of ["Shift", "Meta", "Control", "Alt", "a", "T"]) expect(press(key), key).toBe(false);
  expect([press("T", { metaKey: true }), press("Tab", { ctrlKey: true }), press("ArrowLeft", { altKey: true }), press("ArrowLeft", { metaKey: true })]).toEqual([false, false, false, false]);
});
