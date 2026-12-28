import { recipeSteps } from "@nutri-bot/core";
import { expect, it } from "vitest";
import { joinStep, splitStep, stepLines, writeStep } from "./steps-field";

const text = "Pisar las lentejas.\nFormar albóndigas.\nCocinar.";

it("un paso por renglón, el mismo texto que ya se guardaba", () => {
  expect(stepLines(text)).toEqual(recipeSteps(text));
  expect(stepLines("")).toEqual([""]);
  expect(writeStep(text, 1, "Formar 20.")).toBe("Pisar las lentejas.\nFormar 20.\nCocinar.");
});
it("Enter parte el paso donde está el cursor", () => {
  expect(splitStep(text, 1, 7, 7)).toEqual({ text: "Pisar las lentejas.\nFormar \nalbóndigas.\nCocinar.", step: 2, caret: 0 });
  expect(splitStep("", 0, 0, 0)).toEqual({ text: "\n", step: 1, caret: 0 });
  // Lo seleccionado se va, como al escribir encima.
  expect(splitStep("uno dos", 0, 3, 4).text).toBe("uno\ndos");
});
it("borrar al principio lo une con el anterior; en el primero no hay con qué", () => {
  expect(joinStep(text, 1)).toEqual({ text: "Pisar las lentejas.Formar albóndigas.\nCocinar.", step: 0, caret: 19 });
  expect(joinStep(text, 0)).toBeNull();
});
it("pegar varios renglones suma varios pasos", () => {
  expect(stepLines(writeStep(text, 2, "Dorar.\r\nHornear."))).toEqual(["Pisar las lentejas.", "Formar albóndigas.", "Dorar.", "Hornear."]);
});
