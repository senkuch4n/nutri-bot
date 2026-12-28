import { describe, expect, it } from "vitest";
import { FOOD_GROUP_VALUES } from "./food-groups";
import { foodSearchText } from "./food-search";
import { averageEnergy, energyProfile, findFoods, foodSections, foodShelves } from "./food-shelves";

const food = (name: string, group: string, kcalPer100 = 0) => ({
  name,
  group,
  searchText: foodSearchText(name),
  kcalPer100,
  proteinPer100: 0,
  carbsPer100: 0,
  fatPer100: 0,
});
const names = (list: readonly { name: string }[]) => list.map((f) => f.name);

describe("foodShelves", () => {
  const groupsOf = (groups: string[]) =>
    foodShelves(groups.map((g) => food(g, g))).map((s) => [s.title, s.groups.map((g) => g.group)]);

  it("cada grupo va en el estante donde se guarda, en el orden de la despensa y no en el que llegan", () => {
    expect(groupsOf(["INFUSIONES", "GRASAS", "HUEVOS", "QUESOS", "VERDURAS", "SALES", "SNACKS_SALADOS"])).toEqual([
      ["Frescos", ["VERDURAS", "HUEVOS"]],
      ["Heladera", ["QUESOS", "GRASAS"]],
      ["Alacena", ["SALES"]],
      ["Dulces y comidas al paso", ["SNACKS_SALADOS"]],
      ["Bebidas", ["INFUSIONES"]],
    ]);
  });

  it("ningún grupo de la tabla se pierde ni se repite", () => {
    const placed = groupsOf([...FOOD_GROUP_VALUES]).flatMap(([, groups]) => groups);
    expect([...placed].sort()).toEqual([...FOOD_GROUP_VALUES].sort());
  });

  it("un grupo que la despensa no conoce aparece igual, en el último estante", () => {
    expect(groupsOf(["ALGAS", "SUPLEMENTOS", "FRUTAS"])).toEqual([
      ["Frescos", ["FRUTAS"]],
      ["Otros", ["SUPLEMENTOS", "ALGAS"]],
    ]);
  });

  it("lleva los alimentos de cada grupo, en el orden en que llegan, y un ancho según cuántos son", () => {
    const [shelf] = foodShelves([food("Banana", "FRUTAS"), food("Acelga", "VERDURAS"), ...["Kiwi", "Pera", "Uva"].map((n) => food(n, "FRUTAS"))]);
    expect(shelf?.groups.map((g) => [g.group, names(g.foods), g.weight])).toEqual([
      ["VERDURAS", ["Acelga"], 1],
      ["FRUTAS", ["Banana", "Kiwi", "Pera", "Uva"], 2],
    ]);
  });

  it("sin alimentos no hay estantes", () => {
    expect(foodShelves([])).toEqual([]);
  });
});

describe("energyProfile", () => {
  it("qué parte de la energía aporta cada uno, con el alcohol incluido", () => {
    // 5×4 = 20, 10×4 = 40, 0, 20×7 = 140 → 200 kcal
    expect(energyProfile({ protein: 5, carbs: 10, fat: 0, alcohol: 20 })).toEqual({ protein: 10, carbs: 20, fat: 0, alcohol: 70 });
  });

  it("sin dato de alcohol, el alcohol no suma", () => {
    expect(energyProfile({ protein: 10, carbs: 10, fat: 0, alcohol: null })).toEqual({ protein: 50, carbs: 50, fat: 0, alcohol: 0 });
  });

  it("lo que no aporta energía no tiene reparto", () => {
    expect(energyProfile({ protein: 0, carbs: 0, fat: 0, alcohol: null })).toBeNull();
  });
});

describe("averageEnergy", () => {
  const all = (part: "protein" | "alcohol") => ({ protein: 0, carbs: 0, fat: 0, alcohol: 0, [part]: 100 });

  it("promedia el reparto de cada alimento; los que no aportan energía no cuentan", () => {
    expect(averageEnergy([all("protein"), null, all("alcohol"), null])).toEqual({ protein: 50, carbs: 0, fat: 0, alcohol: 50 });
  });

  it("si ninguno aporta, no hay promedio: no son tres ceros", () => {
    expect(averageEnergy([null, null])).toBeNull();
    expect(averageEnergy([])).toBeNull();
  });
});

describe("findFoods", () => {
  const foods = [food("Limón, crudo", "FRUTAS", 30), food("Bebida de limón", "BEBIDAS_CON_AZUCAR", 45), food("Agua", "BEBIDAS_SIN_AZUCAR", 0)];

  it("sin nada elegido, los deja como llegan", () => {
    expect(names(findFoods(foods, { query: " ", group: "", sort: "name" }))).toEqual(["Limón, crudo", "Bebida de limón", "Agua"]);
  });

  it("busca sin tildes en todos los grupos y pone primero el que empieza con lo escrito", () => {
    const found = findFoods([...foods].reverse(), { query: "LIMON", group: "", sort: "name" });
    expect(names(found)).toEqual(["Limón, crudo", "Bebida de limón"]);
  });

  it("suma el grupo a la búsqueda", () => {
    expect(names(findFoods(foods, { query: "limon", group: "FRUTAS", sort: "name" }))).toEqual(["Limón, crudo"]);
  });

  it("ordenar por un valor manda sobre la coincidencia", () => {
    expect(names(findFoods(foods, { query: "limon", group: "", sort: "kcalPer100" }))).toEqual(["Bebida de limón", "Limón, crudo"]);
  });

  it("si solo se escribieron signos, nada coincide", () => {
    expect(findFoods(foods, { query: "¿?", group: "", sort: "name" })).toEqual([]);
  });
});

describe("foodSections", () => {
  const list = [food("Arroz con leche", "POSTRES_Y_HELADOS"), food("Raro", "ALGAS"), food("Arroz", "LEGUMBRES_CEREALES"), food("Flan", "POSTRES_Y_HELADOS")];
  const read = (order: "match" | "table") => foodSections(list, order).map((s) => [s.group, names(s.foods)]);

  it("por coincidencia, primero el grupo del mejor resultado", () => {
    expect(read("match")).toEqual([
      ["POSTRES_Y_HELADOS", ["Arroz con leche", "Flan"]],
      ["ALGAS", ["Raro"]],
      ["LEGUMBRES_CEREALES", ["Arroz"]],
    ]);
  });

  it("por tabla, en el orden de SARA 2 y lo desconocido al final", () => {
    expect(read("table").map(([group]) => group)).toEqual(["LEGUMBRES_CEREALES", "POSTRES_Y_HELADOS", "ALGAS"]);
  });
});
