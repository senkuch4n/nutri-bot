import { describe, expect, it, vi } from "vitest";
import { createFoodsHistory, foodsHref, readFoodsPlace } from "./foods-history";

/** Historial como el del navegador: `back()` llega después, con un `popstate`. */
function setup(start = "/alimentos") {
  const entries: { url: string; state: unknown }[] = [{ url: start, state: null }];
  let at = 0;
  let replaced = 0;
  const pending: (() => void)[] = [];
  const history = {
    get state() {
      return entries[at]!.state;
    },
    pushState: (state: unknown, _: string, url: string) => {
      entries.splice(at + 1, Infinity, { url, state });
      at += 1;
    },
    replaceState: (state: unknown, _: string, url?: string) => {
      // Sin dirección, como el navegador: queda la que estaba.
      entries[at] = { url: url ?? entries[at]!.url, state };
      replaced += 1;
    },
    back: () => pending.push(() => ((at = Math.max(0, at - 1)), nav.popped())),
  };
  const location = {
    get pathname() {
      return entries[at]!.url.split("?")[0]!;
    },
    get search() {
      return new URL(entries[at]!.url, "http://x").search;
    },
  };
  const show = vi.fn();
  const nav = createFoodsHistory({ history, location } as never, show);
  return {
    nav,
    show,
    urls: () => entries.map((e) => e.url),
    at: () => at,
    replaced: () => replaced,
    /** Next reescribe el estado de la entrada sin lo ajeno: al revalidar una acción o al tocar un enlace a la misma dirección. */
    strip: () => (entries[at]!.state = { __NA: true }),
    state: () => entries[at]!.state,
    forward: () => ((at += 1), nav.popped()),
    /** La página se recarga, o se vuelve a ella desde otra pantalla: el historial del navegador es lo único que queda. */
    reload: () => createFoodsHistory({ history, location } as never, show),
    /** Un enlace de la app a la misma pantalla. */
    link: (url: string) => (history.pushState(null, "", url), nav.synced()),
    settle: () => pending.splice(0).forEach((run) => run()),
    back: () => history.back(),
  };
}
const HOME = { group: "", inactive: false, food: null };

describe("la dirección de Alimentos", () => {
  it("dice en qué grupo se está o qué alimento está abierto", () => {
    expect(foodsHref(HOME)).toBe("/alimentos");
    expect(foodsHref({ ...HOME, group: "QUESOS" })).toBe("/alimentos?grupo=QUESOS");
    expect(foodsHref({ ...HOME, inactive: true })).toBe("/alimentos?inactivos=1");
    // La ficha vuelve con ese mismo enlace.
    expect(foodsHref({ ...HOME, group: "QUESOS", food: "a 1" })).toBe("/alimentos?alimento=a%201");
  });

  it("se lee como se escribe", () => {
    expect(readFoodsPlace("?grupo=QUESOS&inactivos=1")).toEqual({ group: "QUESOS", inactive: true, food: null });
    expect(readFoodsPlace("?alimento=a%201")).toEqual({ ...HOME, food: "a 1" });
    expect(readFoodsPlace("")).toEqual(HOME);
  });
});

describe("createFoodsHistory", () => {
  it("entrar a un grupo agrega una sola entrada, y el Atrás del navegador vuelve a los estantes", () => {
    const t = setup();
    t.nav.enter("/alimentos?grupo=QUESOS");
    t.nav.replace("/alimentos?alimento=a");
    expect(t.urls()).toEqual(["/alimentos", "/alimentos?alimento=a"]);
    expect(t.show).not.toHaveBeenCalled();
    t.back();
    t.settle();
    expect(t.show).toHaveBeenLastCalledWith(HOME);
  });

  it("volver con el botón saca esa entrada, sin volver a mostrar nada", () => {
    const t = setup();
    t.nav.enter("/alimentos?grupo=QUESOS");
    t.nav.replace("/alimentos?alimento=a");
    t.nav.leave();
    t.settle();
    expect(t.at()).toBe(0);
    expect(t.show).not.toHaveBeenCalled();
  });

  it("al llegar con un alimento ya abierto, volver no sale de la pantalla", () => {
    const t = setup("/alimentos?alimento=a");
    t.nav.leave();
    t.settle();
    expect(t.urls()).toEqual(["/alimentos"]);
  });

  it("entrar a otro grupo mientras el navegador todavía está volviendo no se pierde", () => {
    const t = setup();
    t.nav.enter("/alimentos?grupo=QUESOS");
    t.nav.leave();
    t.nav.enter("/alimentos?grupo=CARNES");
    t.nav.replace("/alimentos?alimento=b");
    t.settle();
    expect(t.urls()).toEqual(["/alimentos", "/alimentos?alimento=b"]);
    expect(t.show).not.toHaveBeenCalled();
  });

  it("lo que escribió la pantalla no vuelve como una novedad; un enlace, sí", () => {
    const t = setup();
    t.nav.enter("/alimentos?grupo=QUESOS");
    t.nav.synced();
    expect(t.show).not.toHaveBeenCalled();
    t.link("/alimentos");
    expect(t.show).toHaveBeenLastCalledWith(HOME);
  });

  it("si el navegador ya está en otra pantalla, no hace nada", () => {
    const t = setup();
    t.link("/recetas");
    t.nav.popped();
    expect(t.show).not.toHaveBeenCalled();
  });

  it("aunque Next borre la marca, volver saca la entrada en lugar de sumar otra", () => {
    const t = setup();
    for (let round = 0; round < 3; round++) {
      t.nav.enter("/alimentos?grupo=QUESOS");
      t.strip();
      t.nav.leave();
      t.settle();
    }
    expect(t.at()).toBe(0);
    expect(t.urls()).toEqual(["/alimentos", "/alimentos?grupo=QUESOS"]);
  });

  it("la marca se repone sin perder lo de Next, y sigue valiendo después de recargar", () => {
    const t = setup();
    t.nav.enter("/alimentos?grupo=QUESOS");
    t.strip();
    t.nav.keep();
    expect(t.state()).toMatchObject({ __NA: true });
    const again = t.reload();
    again.leave();
    t.settle();
    expect(t.at()).toBe(0);
  });

  it("no marca una entrada que no agregó: con un grupo en el enlace, volver no sale de la pantalla", () => {
    const t = setup("/alimentos?grupo=QUESOS");
    t.nav.keep();
    expect(t.state()).toBeNull();
    t.nav.leave();
    t.settle();
    expect(t.urls()).toEqual(["/alimentos"]);
  });

  it("un enlace a los estantes desde un grupo: entrar otra vez y volver deja en ellos", () => {
    const t = setup();
    t.nav.enter("/alimentos?grupo=QUESOS");
    t.link("/alimentos");
    t.nav.keep();
    expect(t.state()).toBeNull();
    t.nav.enter("/alimentos?grupo=CARNES");
    t.nav.leave();
    t.settle();
    expect(t.at()).toBe(2);
  });

  it("Adelante vuelve a una entrada marcada: de ahí también se vuelve", () => {
    const t = setup();
    t.nav.enter("/alimentos?grupo=QUESOS");
    t.strip();
    t.nav.keep();
    t.nav.leave();
    t.settle();
    t.forward();
    expect(t.show).toHaveBeenLastCalledWith({ ...HOME, group: "QUESOS" });
    t.nav.leave();
    t.settle();
    expect(t.at()).toBe(0);
  });

  it("escribir en el buscador no toca el historial si la dirección no cambia", () => {
    const t = setup();
    t.nav.enter("/alimentos");
    for (let letter = 0; letter < 5; letter++) t.nav.replace("/alimentos");
    expect(t.replaced()).toBe(0);
    t.nav.replace("/alimentos?grupo=QUESOS");
    expect(t.replaced()).toBe(1);
  });
});
