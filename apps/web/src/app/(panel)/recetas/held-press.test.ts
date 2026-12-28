import { expect, it } from "vitest";
import { isHeldPress, isShortcut } from "./held-press";

it("solo es repetición un Enter sostenido", () => {
  expect(isHeldPress({ key: "Enter", repeat: true })).toBe(true);
  expect(isHeldPress({ key: "Enter", repeat: false })).toBe(false);
  // El espacio aprieta al soltarlo, y las flechas sostenidas siguen recorriendo.
  expect(isHeldPress({ key: " ", repeat: true })).toBe(false);
  expect(isHeldPress({ key: "ArrowDown", repeat: true })).toBe(false);
});

it("con Alt, Cmd o Ctrl es un atajo del navegador (Atrás con Alt o Cmd y la flecha): no es de la pantalla", () => {
  const plain = { altKey: false, metaKey: false, ctrlKey: false };
  expect(isShortcut(plain)).toBe(false);
  for (const key of ["altKey", "metaKey", "ctrlKey"]) expect(isShortcut({ ...plain, [key]: true })).toBe(true);
});
