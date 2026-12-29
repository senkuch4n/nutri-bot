import { describe, expect, it } from "vitest";
import { energySource, parsePortionGrams, readEnergy, sortFoodsBy, foodInitial } from "./food-browse";

const food = (name: string, kcalPer100: number, proteinPer100: number) => ({
  name,
  kcalPer100,
  proteinPer100,
  carbsPer100: 0,
  fatPer100: 0,
});

describe("sortFoodsBy", () => {
  const foods = [food("Acelga", 20, 2), food("Banana", 90, 1), food("Queso", 300, 25), food("Tofu", 80, 2)];
  const names = (list: readonly { name: string }[]) => list.map((f) => f.name);

  it("por nombre conserva el orden en que llegan", () => {
    expect(names(sortFoodsBy(foods, "name"))).toEqual(["Acelga", "Banana", "Queso", "Tofu"]);
  });

  it("por nutriente va de mayor a menor, y los empates quedan en el orden en que llegan", () => {
    expect(names(sortFoodsBy(foods, "proteinPer100"))).toEqual(["Queso", "Acelga", "Tofu", "Banana"]);
    expect(names(sortFoodsBy(foods, "kcalPer100"))).toEqual(["Queso", "Banana", "Tofu", "Acelga"]);
  });

  it("no modifica la lista original", () => {
    sortFoodsBy(foods, "kcalPer100");
    expect(names(foods)).toEqual(["Acelga", "Banana", "Queso", "Tofu"]);
  });
});

describe("energySource", () => {
  it("reparte la energía con los factores de Atwater y nombra la mayor", () => {
    // 10×4 = 40, 5×4 = 20, 10×9 = 90 → 150 kcal
    const { shares, main } = energySource({ protein: 10, carbs: 5, fat: 10, alcohol: null });
    expect(shares.map((s) => s.key)).toEqual(["protein", "carbs", "fat"]);
    expect(shares.map((s) => Math.round(s.percent))).toEqual([27, 13, 60]);
    expect(main).toEqual({ label: "grasas", percent: 60 });
  });

  it("cuenta el alcohol cuando hay", () => {
    const { shares, main } = energySource({ protein: 0, carbs: 1, fat: 0, alcohol: 10 });
    expect(shares.at(-1)).toMatchObject({ key: "alcohol" });
    expect(main).toEqual({ label: "alcohol", percent: 95 });
  });

  it("sin macros (agua, sal) no hay energía que repartir", () => {
    const { shares, main } = energySource({ protein: 0, carbs: 0, fat: 0 });
    expect(shares.every((s) => s.percent === 0)).toBe(true);
    expect(main).toBeNull();
  });
});

describe("parsePortionGrams", () => {
  it("acepta coma o punto y descarta lo que no es una cantidad", () => {
    expect(parsePortionGrams("37,5")).toBe(37.5);
    expect(parsePortionGrams("120")).toBe(120);
    expect(["", "0", "-5", "abc"].map(parsePortionGrams)).toEqual([0, 0, 0, 0]);
  });
});

describe("foodInitial", () => {
  it("mayúscula y sin tilde, pero conserva la ñ", () => {
    expect(["Banana", "ácido", " ñandú", "Ñoquis"].map(foodInitial)).toEqual(["B", "A", "Ñ", "Ñ"]);
  });
  it("lo que no empieza con letra va con #", () => {
    expect(["7 Up", "", "«Light»"].map(foodInitial)).toEqual(["#", "#", "#"]);
  });
});

describe("sortFoodsBy por fibra", () => {
  it("deja al final los que no la informan, después del 0", () => {
    const of = (name: string, fiberPer100: number | null) => ({ name, fiberPer100, kcalPer100: 0, proteinPer100: 0, carbsPer100: 0, fatPer100: 0 });
    const foods = [of("sin dato", null), of("nada", 0), of("mucha", 8)];
    expect(sortFoodsBy(foods, "fiberPer100").map((f) => f.name)).toEqual(["mucha", "nada", "sin dato"]);
  });
});

describe("readEnergy", () => {
  const read = (protein: number, carbs: number, fat: number, alcohol: number | null = null) => readEnergy({ protein, carbs, fat, alcohol });

  it("nombra al que aporta casi todo, o la mayor parte", () => {
    expect(read(0, 0, 100)).toMatchObject({ text: "Casi todas sus calorías vienen de las grasas.", main: ["fat"] });
    expect(read(30.5, 0, 3.2)).toMatchObject({ text: "Sus calorías vienen sobre todo de las proteínas.", main: ["protein"] });
    expect(read(0.1, 2.7, 0, 10.4)).toMatchObject({ text: "Sus calorías vienen sobre todo del alcohol.", main: ["alcohol"] });
  });

  it("nombra a dos, primero el mayor", () => {
    expect(read(1.8, 2.1, 0.2)).toMatchObject({ text: "Sus calorías vienen de los carbohidratos y de las proteínas.", main: ["carbs", "protein"] });
  });

  it("con más de la mitad en uno y los otros parejos, nombra a ese; si dos hacen casi todo, a los dos", () => {
    expect(read(5.4, 2.3, 2.3 * 4 / 9)).toMatchObject({ text: "Sus calorías vienen sobre todo de las proteínas.", main: ["protein"] });
    expect(read(5.2, 4.8, 0).main).toEqual(["protein", "carbs"]);
  });

  it("dice que están repartidas o que no aporta", () => {
    expect(read(9, 9, 4).text).toBe("Sus calorías están repartidas entre los tres macros.");
    expect(read(0, 0, 0)).toEqual({ text: "No aporta calorías.", percent: { protein: 0, carbs: 0, fat: 0, alcohol: 0 }, main: [] });
  });

  it("los porcentajes redondeados suman 100", () => {
    for (const reading of [read(1, 1, 4 / 9), read(1.8, 2.1, 0.2), read(7, 3, 1.3)]) {
      expect(Object.values(reading.percent).reduce((a, b) => a + b)).toBe(100);
    }
  });
});
