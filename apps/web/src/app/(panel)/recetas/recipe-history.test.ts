import { describe, expect, it, vi } from "vitest";
import { createRecipeHistory } from "./recipe-history";

/** Historial como el del navegador: `back()` llega después, con un `popstate`. */
function setup(start = "/recetas") {
  const entries: { url: string; state: unknown }[] = [{ url: start, state: null }];
  let at = 0;
  const pending: (() => void)[] = [];
  const history = {
    get state() {
      return entries[at]!.state;
    },
    pushState: (state: unknown, _: string, url: string) => {
      entries.splice(at + 1, Infinity, { url, state });
      at += 1;
    },
    replaceState: (state: unknown, _: string, url: string) => {
      entries[at] = { url, state };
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
  const nav = createRecipeHistory({ history, location } as never, show);
  return {
    nav,
    show,
    urls: () => entries.map((e) => e.url),
    url: () => entries[at]!.url,
    at: () => at,
    state: () => entries[at]!.state,
    /** El router cambia la entrada por otra, con sus datos adentro. */
    replace: (url: string) => void (entries[at] = { url, state: { __NA: true } }),
    settle: () => pending.splice(0).forEach((run) => run()),
    back: () => history.back(),
    /** Atrás o Adelante del navegador, que se procesan al apretarlos. Sin una entrada de ese lado no pasa nada. */
    press: (step: 1 | -1) => {
      pending.splice(0).forEach((run) => run());
      if (!entries[at + step]) return;
      at += step;
      nav.popped();
    },
  };
}

describe("createRecipeHistory", () => {
  it("abrir agrega una entrada y el Atrás del navegador cierra", () => {
    const t = setup();
    t.nav.open("a", "/recetas?receta=a");
    expect(t.show).toHaveBeenLastCalledWith("a");
    expect(t.url()).toBe("/recetas?receta=a");
    t.back();
    t.settle();
    expect(t.show).toHaveBeenLastCalledWith(null);
    expect(t.url()).toBe("/recetas");
  });

  it("cerrar desde la pantalla vuelve a la entrada de la biblioteca, sin sumar otra", () => {
    const t = setup("/recetas?estado=revisar");
    t.nav.open("a", "/recetas?estado=revisar&receta=a");
    t.nav.close("/recetas?estado=revisar");
    expect(t.show).toHaveBeenLastCalledWith(null);
    t.settle();
    expect(t.url()).toBe("/recetas?estado=revisar");
    t.nav.open("b", "/recetas?estado=revisar&receta=b");
    expect(t.urls()).toEqual(["/recetas?estado=revisar", "/recetas?estado=revisar&receta=b"]);
  });

  it("si se llegó con la receta en la dirección (al volver de editarla), cerrar no sale de Recetas", () => {
    const t = setup("/recetas?receta=a");
    t.nav.close("/recetas");
    t.settle();
    expect(t.urls()).toEqual(["/recetas"]);
  });

  it("reabrir mientras se cierra no pierde la receta ni deja entradas de más", () => {
    const t = setup();
    t.nav.open("a", "/recetas?receta=a");
    t.nav.close("/recetas");
    t.nav.open("b", "/recetas?receta=b");
    t.nav.synced(); // el router avisa de la dirección anterior, todavía vieja
    expect(t.show).toHaveBeenLastCalledWith("b");
    t.settle();
    expect(t.show).toHaveBeenLastCalledWith("b");
    expect(t.urls()).toEqual(["/recetas", "/recetas?receta=b"]);
  });

  it("la receta recién creada tiene la biblioteca detrás: cerrarla vuelve a ella y no deja dos iguales", () => {
    const t = setup();
    t.nav.open("modal", "/recetas/nueva");
    t.replace("/recetas?receta=n1");
    t.nav.adopt("n1");
    expect(t.state()).toMatchObject({ __NA: true });
    t.nav.close("/recetas");
    t.settle();
    expect(t.show).toHaveBeenLastCalledWith(null);
    expect([t.url(), t.at()]).toEqual(["/recetas", 0]);
  });

  it("adoptar no toca una dirección que ya es de otra", () => {
    const t = setup();
    t.nav.open("a", "/recetas?receta=a");
    const before = t.state();
    t.nav.adopt("n1");
    expect(t.state()).toBe(before);
  });

  it("abrir y cerrar otra antes de que el navegador vuelva deja la biblioteca, sin entradas de más", () => {
    const t = setup();
    t.nav.open("a", "/recetas?receta=a");
    t.nav.close("/recetas");
    t.nav.open("b", "/recetas?receta=b");
    t.nav.close("/recetas");
    t.settle();
    expect(t.show).toHaveBeenLastCalledWith(null);
    expect(t.url()).toBe("/recetas");
    t.nav.open("c", "/recetas?receta=c");
    expect(t.urls()).toEqual(["/recetas", "/recetas?receta=c"]);
  });

  it("cerrar dos veces seguidas vuelve una sola entrada", () => {
    const t = setup("/turnos");
    t.nav.open("x", "/recetas"); // la entrada de la biblioteca, detrás de otra pantalla
    t.nav.open("a", "/recetas?receta=a");
    t.nav.close("/recetas");
    t.nav.close("/recetas");
    t.settle();
    expect(t.url()).toBe("/recetas");
    expect(t.show).toHaveBeenLastCalledWith(null);
  });

  it("una receta que no está sale de la dirección sin sumar ni sacar entradas", () => {
    const t = setup("/recetas?estado=revisar&receta=borrada");
    t.nav.forget("borrada", "/recetas?estado=revisar");
    expect(t.urls()).toEqual(["/recetas?estado=revisar"]);
  });

  it("no toca la dirección si ya es de otra receta o de otra pantalla", () => {
    const other = setup("/recetas?receta=a");
    other.nav.forget("borrada", "/recetas");
    expect(other.url()).toBe("/recetas?receta=a");
    const away = setup("/recetas/borrada");
    away.nav.forget("borrada", "/recetas");
    expect(away.url()).toBe("/recetas/borrada");
  });

  it("al irse a otra pantalla no toca lo que se ve", () => {
    const t = setup("/recetas/a");
    t.nav.popped();
    expect(t.show).not.toHaveBeenCalled();
  });

  it("cualquier secuencia de abrir, cerrar, Atrás y Adelante termina mostrando lo que dice la dirección", () => {
    for (let seed = 1; seed <= 400; seed++) {
      const random = randomFrom(seed);
      const t = setup();
      const steps: string[] = [];
      for (let i = 0; i < 25; i++) {
        // Como en la pantalla: con una receta abierta se la puede cerrar, y sin ninguna, abrir otra.
        const shown = t.show.mock.lastCall?.[0] ?? null;
        const possible = [...(shown ? ["cerrar"] : ["abrir a", "abrir b", "abrir c"]), "atrás", "adelante", "esperar"];
        const step = possible[Math.floor(random() * possible.length)]!;
        steps.push(step);
        const id = step.startsWith("abrir") ? step.slice(-1) : null;
        if (id) t.nav.open(id, `/recetas?receta=${id}`);
        else if (step === "cerrar") t.nav.close("/recetas");
        else if (step === "atrás") t.press(-1);
        else if (step === "adelante") t.press(1);
        else t.settle();
        // Lo pedido se ve en el acto.
        if (id || step === "cerrar") expect(t.show, steps.join(", ")).toHaveBeenLastCalledWith(id);
      }
      t.settle();
      t.nav.synced();
      const label = `semilla ${seed}: ${steps.join(", ")}`;
      expect(t.show.mock.lastCall?.[0] ?? null, label).toBe(new URL(t.url(), "http://x").searchParams.get("receta"));
      // Y desde ahí, cerrar siempre lleva a la biblioteca.
      if (t.show.mock.lastCall?.[0]) t.nav.close("/recetas");
      t.settle();
      expect([t.show.mock.lastCall?.[0] ?? null, t.url()], label).toEqual([null, "/recetas"]);
    }
  });
});

/** Números al azar que se repiten con la misma semilla. */
function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}
