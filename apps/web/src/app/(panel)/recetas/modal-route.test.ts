import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createModalRoute } from "./modal-route";

const PATH = "/recetas/nueva";
const CLOSE_MS = 300;

/** Una pestaña de mentira: el historial responde después, como el de verdad, y el router avisa cuando cambió la dirección. */
function tab(guard: "clean" | "dirty" | "saving" = "clean") {
  const entries = ["/inicio", "/recetas"];
  let at = 1;
  const state = { guard, leave: true, open: false, asked: 0 };
  /** El router terminó de cambiar de pantalla. */
  const arrive = () => route.arrived(entries[at] === PATH);
  const go = (n: number) => {
    setTimeout(() => {
      if (at + n < 0 || at + n >= entries.length) return;
      at += n;
      arrive();
    });
  };
  const push = (href: string) => {
    entries.splice(at + 1, Infinity, href);
    at += 1;
  };
  const route = createModalRoute({
    path: PATH,
    closeMs: () => CLOSE_MS,
    show: (open) => (state.open = open),
    push,
    replace: (href) => {
      entries[at] = href;
      arrive();
    },
    go,
    guard: () => state.guard,
    confirm: async () => {
      state.asked += 1;
      return state.leave;
    },
  });
  return {
    state,
    route,
    arrive,
    go,
    entries,
    url: () => entries[at],
    /** Abre desde el botón y espera a que llegue la pantalla. */
    opened: () => {
      route.open();
      arrive();
    },
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe("abrir", () => {
  it("se ve en el acto, sin esperar a que llegue la pantalla, y el segundo clic no suma otra entrada", () => {
    const t = tab();
    t.route.open();
    expect(t.state.open).toBe(true);
    t.route.open();
    t.arrive();
    t.route.open();
    expect(t.entries).toEqual(["/inicio", "/recetas", PATH]);
  });

  it("Adelante lo vuelve a abrir", async () => {
    const t = tab();
    t.opened();
    void t.route.close();
    await pass(CLOSE_MS + 10);
    expect([t.state.open, t.url()]).toEqual([false, "/recetas"]);
    t.go(1);
    await pass(10);
    expect([t.state.open, t.url()]).toEqual([true, PATH]);
  });
});

describe("cerrar", () => {
  it("primero vuelve al botón y recién después cambia la dirección", async () => {
    const t = tab();
    t.opened();
    void t.route.close();
    await pass(CLOSE_MS - 10);
    expect([t.state.open, t.url()]).toEqual([false, PATH]);
    await pass(20);
    expect(t.url()).toBe("/recetas");
  });

  it("antes de que llegue la pantalla también queda en la biblioteca", async () => {
    const t = tab();
    t.route.open();
    void t.route.close();
    await pass(CLOSE_MS + 10);
    t.arrive();
    await pass(10);
    expect([t.state.open, t.url()]).toEqual([false, "/recetas"]);
  });

  it("si se lo vuelve a abrir a mitad de camino se queda, con una sola entrada", async () => {
    const t = tab();
    t.opened();
    void t.route.close();
    await pass(100);
    t.route.open();
    await pass(CLOSE_MS * 2);
    expect([t.state.open, t.url(), t.entries.length]).toEqual([true, PATH, 3]);
  });

  it("si se lo abre justo cuando se está yendo, vuelve a entrar", async () => {
    const t = tab();
    t.opened();
    void t.route.close();
    await vi.advanceTimersByTimeAsync(CLOSE_MS);
    t.route.open();
    await pass(10);
    t.arrive();
    await pass(CLOSE_MS * 2);
    expect([t.state.open, t.url(), t.entries.length]).toEqual([true, PATH, 3]);
  });

  it("con cambios pregunta: quedarse no toca nada, salir cierra", async () => {
    const t = tab("dirty");
    t.opened();
    t.state.leave = false;
    void t.route.close();
    await pass(CLOSE_MS * 2);
    expect([t.state.asked, t.state.open, t.url()]).toEqual([1, true, PATH]);
    t.state.leave = true;
    void t.route.close();
    await pass(CLOSE_MS * 2);
    expect([t.state.asked, t.state.open, t.url()]).toEqual([2, false, "/recetas"]);
  });

  it("mientras guarda no se cierra ni pregunta", async () => {
    const t = tab("saving");
    t.opened();
    void t.route.close();
    t.go(-1);
    await pass(CLOSE_MS * 2);
    expect([t.state.asked, t.state.open, t.url()]).toEqual([0, true, PATH]);
  });
});

describe("Atrás", () => {
  it("sin cambios cierra en el acto y no retrocede de más", async () => {
    const t = tab();
    t.opened();
    t.go(-1);
    await pass(10);
    expect(t.state.open).toBe(false);
    await pass(CLOSE_MS * 2);
    expect([t.state.asked, t.url()]).toEqual([0, "/recetas"]);
  });

  it("con cambios vuelve a la dirección del modal y pregunta una sola vez", async () => {
    const t = tab("dirty");
    t.opened();
    t.state.leave = false;
    t.go(-1);
    await pass(CLOSE_MS * 2);
    expect([t.state.asked, t.state.open, t.url()]).toEqual([1, true, PATH]);
    t.state.leave = true;
    t.go(-1);
    await pass(CLOSE_MS * 2);
    expect([t.state.asked, t.state.open, t.url()]).toEqual([2, false, "/recetas"]);
  });

  it("dos veces seguidas con cambios: vuelve al modal y pregunta cada vez", async () => {
    const t = tab("dirty");
    t.opened();
    t.state.leave = false;
    for (const apart of [5, 30, 200]) {
      t.go(-1);
      await pass(apart);
      t.go(-1);
      await pass(CLOSE_MS * 2);
      expect([t.state.open, t.url()]).toEqual([true, PATH]);
    }
    expect(t.state.asked).toBe(6);
  });

  it("durante el cierre no se pasa de largo de la biblioteca", async () => {
    const t = tab();
    t.opened();
    void t.route.close();
    await pass(50);
    t.go(-1);
    await pass(CLOSE_MS * 2);
    expect([t.state.open, t.url()]).toEqual([false, "/recetas"]);
  });

  it("reabrir después de Atrás recupera la dirección del modal", async () => {
    const t = tab();
    t.opened();
    t.go(-1);
    await pass(50);
    t.route.open();
    await pass(CLOSE_MS * 2);
    expect([t.state.open, t.url(), t.entries.length]).toEqual([true, PATH, 3]);
  });
});

describe("guardada", () => {
  it("vuelve al botón y ocupa la entrada del modal: Atrás no lo reabre", async () => {
    const t = tab("dirty");
    t.opened();
    t.route.leaveTo("/recetas?receta=r9");
    expect(t.state.open).toBe(false);
    await pass(CLOSE_MS + 10);
    expect([t.state.asked, t.url(), t.entries]).toEqual([0, "/recetas?receta=r9", ["/inicio", "/recetas", "/recetas?receta=r9"]]);
  });

  it("Atrás mientras se cierra no pierde la receta nueva", async () => {
    const t = tab("dirty");
    t.opened();
    t.route.leaveTo("/recetas?receta=r9");
    t.go(-1);
    await pass(CLOSE_MS * 2);
    expect([t.state.asked, t.state.open, t.url()]).toEqual([0, false, "/recetas?receta=r9"]);
  });
});
