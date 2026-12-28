import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { foodLabel, householdForGrams, readFoodName, scaleHousehold } from "./food-reading";

describe("cómo se lee el nombre de un alimento", () => {
  it.each([
    // Lo que es, y aparte lo que lo califica.
    ["Lentejas, hervidas", "Lentejas", "hervidas"],
    ["Aceite de oliva", "Aceite de oliva", ""],
    ["Avena, arrollada, cruda", "Avena", "arrollada, cruda"],
    // Una parte conocida se dice junta.
    ["Pollo, pechuga sin piel, crudo", "Pechuga de pollo", "sin piel, crudo"],
    ["Huevo de gallina, clara, cruda", "Clara de huevo de gallina", "cruda"],
    ["Acelga, pencas, hervidas", "Pencas de acelga", "hervidas"],
    ["Papa, puré instantáneo (polvo)", "Puré de papa", "instantáneo (polvo)"],
    // La segunda parte ya nombra a la primera.
    ["Tomate, puré de tomate", "Puré de tomate", ""],
    ["Tomate, puré de tomate, hervido", "Puré de tomate", "hervido"],
    // De dos nombres manda el primero.
    ["Ají rojo / morrón rojo, crudo", "Ají rojo", "o morrón rojo, crudo"],
    // Entre paréntesis hay una aclaración, con sus propias comas.
    ["Chorizo (horno/parrilla)", "Chorizo", "horno/parrilla"],
    ["Arroz listo para preparar (tipo cuatro quesos, primavera, etc.)", "Arroz listo para preparar", "tipo cuatro quesos, primavera, etc."],
    // «PROMEDIO» es de la tabla, no del alimento.
    ["Cerdo, PROMEDIO, crudo", "Cerdo", "crudo"],
    ["Cerdo, PROMEDIO (horno/parrilla)", "Cerdo", "horno/parrilla"],
    ["Pollo, pechugado", "Pollo", "pechugado"],
    // Una barra adentro del paréntesis es de la aclaración, no de otro nombre.
    ["Hamburguesa de pollo (pollería / granja)", "Hamburguesa de pollo", "pollería / granja"],
    ["Cheesecake (panadería / confitería)", "Cheesecake", "panadería / confitería"],
    ["Alimento a base de almendras (leche de almendras)", "Alimento a base de almendras", "leche de almendras"],
    ["Bizcochos de grasa (panadería) / Criollitos, Libritos (pan con grasa)", "Bizcochos de grasa", "panadería, o Criollitos, Libritos (pan con grasa)"],
    ["Sopa (crema) instantánea (polvo)", "Sopa (crema) instantánea", "polvo"],
    ["Salsa (tomate (perita), ajo)", "Salsa", "tomate (perita), ajo"],
    // La coma de un número no separa nada.
    ["Leche 1,5% de grasa, fluida", "Leche 1,5% de grasa", "fluida"],
    ["Pan (sin cerrar, a mano", "Pan (sin cerrar, a mano", ""],
    ["  Pan   rallado ", "Pan rallado", ""],
    ["", "", ""],
  ])("%s", (name, main, rest) => {
    expect(readFoodName(name)).toEqual({ main, rest });
  });
});

/** Los nombres de la tabla SARA 2, los que ve cualquier consultorio. */
const CATALOGUE: string[] = JSON.parse(readFileSync(new URL("../../db/data/sara2/alimentos.json", import.meta.url), "utf8")).foods.map((f: { name: string }) => f.name);
const words = (s: string) => (s.toLocaleLowerCase("es").match(/[\p{L}\d%]+/gu) ?? []).sort();
const balanced = (s: string) => {
  let depth = 0;
  for (const c of s) if ((depth += c === "(" ? 1 : c === ")" ? -1 : 0) < 0) return false;
  return depth === 0;
};
/** Palabras de `a` que no están en `b`. */
const lost = (a: string[], b: string[]) => a.filter((w) => !b.includes(w));

describe("todos los nombres del catálogo", () => {
  it("se leen sin perder nada y sin paréntesis a medias", () => {
    expect(CATALOGUE.length).toBeGreaterThan(800);
    for (const name of CATALOGUE) {
      const { main, rest } = readFoodName(name);
      expect(main, name).not.toBe("");
      expect([balanced(main), balanced(rest)], name).toEqual([true, true]);
      expect(lost(words(name), words(`${main} ${rest}`)), name).toEqual(name.includes("PROMEDIO") ? ["promedio"] : []);
    }
  });

  it("lo que se guarda no pierde nada y se vuelve a leer igual", () => {
    for (const name of CATALOGUE) {
      const label = foodLabel(name);
      if (label === null) continue;
      expect(lost(words(name), words(label)), name).toEqual([]);
      expect(balanced(label), name).toBe(true);
      expect(readFoodName(label), name).toEqual(readFoodName(name));
    }
  });
});

describe("el nombre que se guarda en la receta", () => {
  it.each([
    // Dicho en otro orden, entero.
    ["Pollo, pechuga sin piel, crudo", "Pechuga de pollo, sin piel, crudo"],
    ["Tomate, puré de tomate, hervido", "Puré de tomate, hervido"],
    ["Papa, puré instantáneo (polvo)", "Puré de papa, instantáneo (polvo)"],
    // En el orden de la tabla no hace falta guardar otro.
    ["Lentejas, hervidas", null],
    ["Hamburguesa de pollo (pollería / granja)", null],
    ["Alimento a base de almendras (leche de almendras)", null],
    ["Ají rojo / morrón rojo, crudo", null],
  ])("%s", (name, label) => {
    expect(foodLabel(name)).toBe(label);
  });
});

describe("una medida casera para otras porciones", () => {
  it.each([
    ["2 ½ tazas", 2, "5 tazas"],
    ["1 taza", 2, "2 tazas"],
    ["2 tazas", 0.5, "1 taza"],
    ["1 taza", 0.5, "½ taza"],
    ["1/2 unidad", 3, "1½ unidades"],
    ["1 1/2 cda", 2, "3 cdas"],
    ["⅓ taza", 3, "1 taza"],
    ["2,5 cucharadas soperas", 2, "5 cucharadas soperas"],
    ["1 lata de atún", 3, "3 latas de atún"],
    ["12 hojas", 4, "48 hojas"],
    ["1 ½ taza", 2, "3 tazas"],
    // De diez en adelante nadie cuenta en cuartos.
    ["15 unidades", 1.25, "19 unidades"],
    // En singular tampoco se inventan palabras.
    ["2 unidades grandes", 0.5, "1 unidad grande"],
    ["2 sobres", 0.5, "1 sobre"],
    ["2 nueces", 0.5, "1 nuez"],
    ["2 porciones", 0.25, "½ porción"],
    ["2 chiles", 0.5, null],
    ["200 ml", 1.5, "300 ml"],
    // Lo original no se toca.
    ["2 ½ tazas", 1, "2 ½ tazas"],
    ["un puñado", 1, "un puñado"],
    // No empieza con una cantidad, o tiene más de una.
    ["un puñado", 2, null],
    ["Media taza", 2, null],
    ["2 o 3 dientes", 2, null],
    ["1-2 hojas", 2, null],
    ["1 taza y media", 2, null],
    ["1 unidad (150 g)", 2, null],
    ["1 taza bien llena de hojas", 2, null],
    // En cuartos no se puede decir con verdad.
    ["1 unidad", 1 / 6, null],
    ["1 taza", 0, null],
    // Una abreviatura que no se conoce no se pluraliza; si no hace falta, sigue.
    ["1 u.", 2, null],
    ["2 u.", 2, "4 u."],
    ["", 2, null],
  ])("%s × %d", (text, factor, said) => {
    expect(scaleHousehold(text, factor)).toBe(said);
  });
});

const TAZA = { name: "taza", plural: null, grams: 200 };
const CDA = { name: "cda", plural: null, grams: 15 };

describe("la medida casera de unos gramos", () => {
  it.each([
    [200, "1 taza"],
    [500, "2½ tazas"],
    [100, "½ taza"],
    // Hasta un 8 % de diferencia se dice igual; con más, no.
    [208, "1 taza"],
    [230, null],
    // 10 g no son «1 taza»: una medida que no coincide no se propone.
    [10, null],
    [0, null],
  ])("%d g", (grams, text) => {
    expect(householdForGrams(grams, [TAZA])).toBe(text);
  });

  it("elige la que mejor coincide y, si empatan, la que se cuenta con menos", () => {
    expect(householdForGrams(15, [TAZA, CDA])).toBe("1 cda");
    expect(householdForGrams(300, [CDA, TAZA])).toBe("1½ tazas");
  });

  it("usa el plural escrito a mano, y sin medidas no dice nada", () => {
    expect(householdForGrams(360, [{ name: "filet", plural: "filetes", grams: 180 }])).toBe("2 filetes");
    expect(householdForGrams(100, [])).toBeNull();
    expect(householdForGrams(null, [TAZA])).toBeNull();
  });
});
