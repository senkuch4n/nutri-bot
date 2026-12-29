import { afterEach, describe, expect, it, vi } from "vitest";
import { FOOD_GROUP_VALUES, foodShelves } from "@nutri-bot/core";
import { LIGHTS, lightOf } from "./foods-lights";
import { SHELF_COOKIE, groupNameIn, nextShelf, readShelf, rememberShelf, shelfOfGroup, startShelf } from "./foods-shelf";

afterEach(() => vi.unstubAllGlobals());

const ALL = ["Frescos", "Heladera", "Alacena", "Dulces y comidas al paso", "Bebidas"];

describe("el estante con el que se empieza", () => {
  it("es el último que se usó", () => {
    expect(startShelf(ALL, { group: "", remembered: "Alacena" })).toBe("Alacena");
  });

  it("sin memoria, o con un estante que no existe o quedó vacío, es el primero", () => {
    expect(startShelf(ALL, { group: "", remembered: null })).toBe("Frescos");
    expect(startShelf(ALL, { group: "", remembered: "Freezer" })).toBe("Frescos");
    expect(startShelf(["Heladera", "Bebidas"], { group: "", remembered: "Alacena" })).toBe("Heladera");
  });

  it("la dirección manda sobre la memoria", () => {
    expect(startShelf(ALL, { group: "QUESOS", remembered: "Bebidas" })).toBe("Heladera");
  });
});

describe("recordar el estante", () => {
  it("lo guarda en una cookie del navegador y lo vuelve a leer", () => {
    const doc = { cookie: "" };
    vi.stubGlobal("document", doc);
    rememberShelf("Dulces y comidas al paso");
    expect(doc.cookie).toMatch(new RegExp(`^${SHELF_COOKIE}=[^ ;]+; path=/`));
    doc.cookie = `otra=1; ${doc.cookie.split(";")[0]}; nb-sidebar=collapsed`;
    expect(readShelf()).toBe("Dulces y comidas al paso");
  });

  it("con el almacenamiento bloqueado no se rompe: no recuerda nada", () => {
    vi.stubGlobal("document", {
      get cookie(): string {
        throw new Error("SecurityError");
      },
      set cookie(_: string) {
        throw new Error("SecurityError");
      },
    });
    expect(() => rememberShelf("Alacena")).not.toThrow();
    expect(readShelf()).toBeNull();
  });

  it("una cookie rota es como no tenerla", () => {
    vi.stubGlobal("document", { cookie: `${SHELF_COOKIE}=%E0%A4%A` });
    expect(readShelf()).toBeNull();
    vi.stubGlobal("document", { cookie: "nb-sidebar=collapsed" });
    expect(readShelf()).toBeNull();
  });
});

describe("los estantes con el teclado", () => {
  it("arriba y abajo van al de al lado y dan la vuelta; Inicio y Fin, a las puntas", () => {
    expect(nextShelf("ArrowDown", 0, 5)).toBe(1);
    expect(nextShelf("ArrowDown", 4, 5)).toBe(0);
    expect(nextShelf("ArrowUp", 0, 5)).toBe(4);
    expect(nextShelf("Home", 3, 5)).toBe(0);
    expect(nextShelf("End", 1, 5)).toBe(4);
    expect(nextShelf("a", 1, 5)).toBeNull();
  });
});

describe("los grupos en su estante", () => {
  it("cada grupo sabe en cuál está, también uno que la despensa no conoce", () => {
    expect(shelfOfGroup("QUESOS")).toBe("Heladera");
    expect(shelfOfGroup("ALGAS")).toBe("Otros");
  });

  it("adentro de Bebidas no hace falta decir que es una bebida", () => {
    expect(groupNameIn("BEBIDAS_CON_AZUCAR", "Bebidas")).toBe("Con azúcar");
    expect(groupNameIn("INFUSIONES", "Bebidas")).toBe("Infusiones");
    expect(groupNameIn("QUESOS", "Heladera")).toBe("Quesos");
  });

  it("cada estante conocido tiene su luz; el de lo suelto usa una de ellas", () => {
    const titles = foodShelves(FOOD_GROUP_VALUES.map((group) => ({ group }))).map((s) => s.title);
    const known = titles.filter((t) => t !== "Otros").map(lightOf);
    expect(new Set(known).size).toBe(LIGHTS.length);
    expect(LIGHTS[lightOf("Otros")]).toBeDefined();
  });
});
