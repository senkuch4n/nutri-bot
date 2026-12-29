import { describe, expect, it } from "vitest";
import { linkRecipeSteps } from "./recipe-steps";

const ing = (name: string, grams: number | null = 100, noQuantity = false) => ({ name, grams, noQuantity });
/** El paso con la cantidad marcada: "Pisar las [lentejas=0]". */
const read = (steps: string[], names: ReturnType<typeof ing>[]) =>
  linkRecipeSteps(steps, names).map(({ parts }) => parts.map((p) => (p.ingredient === null ? p.text : `[${p.text}=${p.ingredient}]`)).join(""));

describe("linkRecipeSteps", () => {
  it("marca cada ingrediente la primera vez que se lo nombra, sin cambiar el texto", () => {
    const steps = ["Pisar las lentejas y mezclarlas con la avena.", "Hornear las lentejas."];
    const names = [ing("Lentejas cocidas"), ing("Avena arrollada")];
    expect(read(steps, names)).toEqual(["Pisar las [lentejas=0] y mezclarlas con la [avena=1].", "Hornear las lentejas."]);
    expect(linkRecipeSteps(steps, names).map(({ parts }) => parts.map((p) => p.text).join(""))).toEqual(steps);
  });

  it("dice qué usa cada paso, también cuando vuelve a nombrarlo", () => {
    expect(linkRecipeSteps(["Lavar la avena.", "Mezclar avena y sal.", "Servir."], [ing("Avena"), ing("Sal", null, true)]).map((s) => s.uses)).toEqual([[0], [0, 1], []]);
  });

  it("si no se sabe cuál es, cuentan todos los que podrían ser; si dice «todo» o «los condimentos», no inventa", () => {
    const names = [ing("Harina integral"), ing("Harina de trigo"), ing("Leche"), ing("Sal", null, true)];
    const steps = ["Unir las harinas con la leche.", "Mezclar todo con la leche.", "Sumar los condimentos a la leche."];
    expect(linkRecipeSteps(steps, names).map((s) => s.uses)).toEqual([[0, 1, 2], [], [2, 3]]);
  });

  it("no distingue tildes, mayúsculas ni plurales, y no corta palabras", () => {
    expect(read(["LIMÓN y tomates; tomatera."], [ing("Limones"), ing("Tomate")])).toEqual(["[LIMÓN=0] y [tomates=1]; tomatera."]);
  });

  it("lee los nombres de la tabla de alimentos", () => {
    expect(read(["Dorar el pollo."], [ing("Pollo, pechuga, sin piel, crudo")])).toEqual(["Dorar el [pollo=0]."]);
  });

  it("el nombre más largo gana, y una palabra que comparten dos no se le da a ninguno", () => {
    expect(read(["Unir la harina de avena con la avena."], [ing("Avena"), ing("Harina de avena")])).toEqual(["Unir la [harina de avena=1] con la [avena=0]."]);
    expect(read(["Sumar el queso."], [ing("Queso rallado"), ing("Queso en hebras")])).toEqual(["Sumar el queso."]);
    expect(read(["Agregar el aceite."], [ing("Aceite"), ing("Aceite")])).toEqual(["Agregar el aceite."]);
  });

  it("si se usa una parte, o el paso ya dice cuánto, no pone el total", () => {
    const names = [ing("Queso")];
    for (const step of ["Sumar la mitad del queso.", "Con el resto de los quesos.", "Agregar 60 g de queso.", "Poner 2 cdas de queso."]) {
      expect(read([step, "Cubrir con el queso."], names)).toEqual([step, "Cubrir con el queso."]);
    }
  });

  it("sin gramos no hay cantidad que mostrar", () => {
    expect(read(["Sumar sal y laurel."], [ing("Sal", null, true), ing("Laurel", null)])).toEqual(["Sumar sal y laurel."]);
  });

  it("no se confunde con signos en el nombre", () => {
    expect(read(["Mezclar (todo)."], [ing("Leche (entera) + crema*")])).toEqual(["Mezclar (todo)."]);
  });
});
