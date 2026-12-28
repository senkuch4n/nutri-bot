import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveResult } from "@/lib/track-save";
import { createSaves, type Lost } from "./save-tracker";

const later = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => ([resolve, reject] = [yes, no]));
  return { promise, resolve, reject };
};
const OK: SaveResult = { ok: true };
const NO: SaveResult = { ok: false, error: "No" };

function setup() {
  const told: Lost[] = [];
  const saves = createSaves({
    tell: (lost) => void told.push(lost),
    hush: (id) => void told.splice(0, told.length, ...told.filter((lost) => lost.id !== id)),
  });
  return { saves, told, texts: () => told.map(({ text }) => text) };
}
const tick = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("lo que está en camino", () => {
  it("de cada menú, dice guardando hasta el último, y si algo no se guardó", async () => {
    const { saves } = setup();
    const { track } = saves.scope("m");
    const [a, b] = [later<SaveResult>(), later<SaveResult>()];
    void track(a.promise);
    void track(b.promise);
    expect([saves.status("m"), saves.status("otro"), saves.dirty()]).toEqual(["saving", "idle", true]);
    a.resolve(NO);
    await tick();
    expect(saves.status("m")).toBe("saving");
    b.resolve(OK);
    await tick();
    expect([saves.status("m"), saves.dirty()]).toEqual(["failed", false]);
    // El cambio volvió atrás y su aviso ya lo dijo: no queda acusando para siempre.
    await vi.advanceTimersByTimeAsync(6000);
    expect(saves.status("m")).toBe("idle");
    await track(Promise.resolve(OK));
    expect(saves.status("m")).toBe("saved");
  });

  it("sin conexión no tira: devuelve un error que se puede mostrar", async () => {
    const { track } = setup().saves.scope("m");
    expect(await track<SaveResult>(Promise.reject(new TypeError("Failed to fetch")))).toEqual({ ok: false, error: "No se pudo guardar. Probá de nuevo." });
  });

  it("lo que espera corre cuando no queda nada, con cómo salió", async () => {
    const { saves } = setup();
    const then = vi.fn();
    saves.whenSaved(then);
    expect(then.mock.calls).toEqual([[true]]);
    const save = later<SaveResult>();
    void saves.scope("m").track(save.promise);
    saves.whenSaved(then);
    save.resolve(NO);
    await tick();
    expect(then.mock.calls).toEqual([[true], [false]]);
  });
});

describe("un texto que se guarda solo", () => {
  type Heading = { title: string; notes: string };
  const heading = (saves: ReturnType<typeof setup>["saves"], send: (value: Heading) => Promise<SaveResult>, stored = { title: "Menú", notes: "" }) =>
    saves.draft<Heading>("m/nombre", stored, {
      problems: ({ title }) => (title.length < 2 ? { title: "Muy corto" } : {}),
      send,
      lost: (value, fields) => fields.map((f) => `${f}=${value[f]}`).join(),
    });

  it("con el nombre inválido guarda igual la nota, con el último nombre que valía, y no se va sin decirlo", async () => {
    const { saves, texts, told } = setup();
    const send = vi.fn(async () => OK);
    const draft = heading(saves, send);
    const leave = draft.attach(() => {});
    draft.write("title", "A");
    draft.write("notes", "Una nota");
    draft.flush();
    await tick();
    expect(send.mock.calls).toEqual([[{ title: "Menú", notes: "Una nota" }]]);
    expect(draft.get()).toEqual({ value: { title: "A", notes: "Una nota" }, problems: { title: "Muy corto" } });
    expect(saves.dirty()).toBe(true);
    leave();
    expect(texts()).toEqual(["title=A"]);
    expect(told[0]!.why).toBe("Muy corto");
    // Al volver sigue ahí, y el aviso se va.
    const back = heading(saves, send);
    back.attach(() => {});
    expect(back.get().value.title).toBe("A");
    expect(texts()).toEqual([]);
  });

  it("se guarda solo en una pausa; escribir mientras se guarda manda después lo último", async () => {
    const { saves } = setup();
    const first = later<SaveResult>();
    const send = vi.fn<(value: Heading) => Promise<SaveResult>>().mockReturnValueOnce(first.promise).mockResolvedValue(OK);
    const draft = heading(saves, send);
    draft.attach(() => {});
    draft.write("title", "Uno");
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(900);
    draft.write("title", "Uno y dos");
    draft.flush();
    expect(send).toHaveBeenCalledTimes(1);
    first.resolve(OK);
    await tick();
    expect(send.mock.calls.map(([value]) => value.title)).toEqual(["Uno", "Uno y dos"]);
    expect(saves.dirty()).toBe(false);
  });

  it("si falla después de irse dice qué, y Reintentar lo guarda", async () => {
    const { saves, told, texts } = setup();
    const save = later<SaveResult>();
    const send = vi.fn<(value: Heading) => Promise<SaveResult>>().mockReturnValueOnce(save.promise).mockResolvedValue(OK);
    const draft = heading(saves, send);
    const leave = draft.attach(() => {});
    draft.write("title", "Nuevo");
    leave();
    expect(texts()).toEqual([]);
    save.resolve(NO);
    await tick();
    expect(texts()).toEqual(["title=Nuevo"]);
    expect([saves.dirty(), saves.status("m")]).toEqual([true, "failed"]);
    told[0]!.action.run();
    await tick();
    expect([texts(), saves.dirty(), saves.status("m")]).toEqual([[], false, "saved"]);
  });

  it("Listo reintenta; si no se puede, no sigue y lo muestra", async () => {
    const { saves } = setup();
    const send = vi.fn<(value: Heading) => Promise<SaveResult>>().mockResolvedValueOnce(NO).mockResolvedValueOnce(NO).mockResolvedValue(OK);
    const show = vi.fn();
    const draft = heading(saves, send);
    draft.attach(show);
    draft.write("title", "Nuevo");
    draft.flush();
    await tick();
    const then = vi.fn();
    saves.finish("m", then);
    await tick();
    expect([then.mock.calls, show.mock.calls.length]).toEqual([[[false]], 1]);
    saves.finish("m", then);
    await tick();
    expect(then.mock.calls).toEqual([[false], [true]]);
    draft.write("title", "A");
    saves.finish("m", then);
    expect(then).toHaveBeenLastCalledWith(false);
    expect(show).toHaveBeenCalledTimes(2);
  });

  it("lo que llega del servidor no pisa lo que se está escribiendo, y sí lo demás", () => {
    const { saves } = setup();
    const draft = heading(saves, async () => OK);
    draft.attach(() => {});
    draft.write("title", "Escribiendo");
    draft.adopt({ title: "De otra pestaña", notes: "Nota de otra pestaña" });
    expect(draft.get().value).toEqual({ title: "Escribiendo", notes: "Nota de otra pestaña" });
  });
});

describe("algo escrito que hay que mandar", () => {
  const unsent = (send: () => Promise<SaveResult>) => ({ lost: "No se agregó «Mate».", action: "Agregar", send });

  it("irse sin mandarlo lo dice, y se puede mandar desde ahí; Listo lo muestra y no sigue", async () => {
    const { saves, told } = setup();
    const { hold } = saves.scope("m");
    const send = vi.fn(async () => OK);
    const show = vi.fn();
    const release = hold("m/desayuno", () => unsent(send), show);
    expect(saves.dirty()).toBe(true);
    const then = vi.fn();
    saves.finish("m", then);
    expect([then.mock.calls, show.mock.calls.length]).toEqual([[[false]], 1]);
    release();
    expect(told.map(({ text, action }) => [text, action.label])).toEqual([["No se agregó «Mate».", "Agregar"]]);
    told[0]!.action.run();
    await tick();
    expect([send.mock.calls.length, told.length, saves.dirty()]).toEqual([1, 0, false]);
  });

  it("si falló y después se va, dice que falló, no que no lo mandó", async () => {
    const { saves, told } = setup();
    const { hold, send } = saves.scope("m");
    const wanted = unsent(async () => NO);
    const release = hold("m/desayuno", () => wanted, () => {});
    await send("m/desayuno", wanted);
    release();
    expect(told.map(({ why, action }) => [why, action.label])).toEqual([["No", "Reintentar"]]);
  });

  it("si falla con el formulario abierto lo dice él; si ya no está, se avisa", async () => {
    const { saves, told } = setup();
    const { hold, send } = saves.scope("m");
    let open = true;
    const wanted = unsent(async () => NO);
    const release = hold("m/desayuno", () => (open ? wanted : null), () => {});
    expect(await send("m/desayuno", wanted)).toEqual({ ok: false, error: "No" });
    expect([told.length, saves.status("m")]).toEqual([0, "failed"]);
    // Cerrarlo a propósito es dejarlo: ya no hay nada sin guardar.
    open = false;
    expect([saves.status("m"), saves.dirty()]).toEqual(["idle", false]);
    open = true;
    const going = send("m/desayuno", wanted);
    open = false;
    await going;
    expect(told.map(({ text, why, action }) => [text, why, action.label])).toEqual([["No se agregó «Mate».", "No", "Reintentar"]]);
    told[0]!.discard();
    release();
    expect([told.length, saves.dirty()]).toEqual([0, false]);
  });
});

describe("borrar un menú o una comida", () => {
  it("lo suyo deja de importar; si al final no se borró, vuelve a contar", () => {
    const { saves, told } = setup();
    const lost = { lost: "No se agregó «Mate».", action: "Agregar", send: async () => OK };
    saves.scope("m").hold("m/desayuno/x", () => lost, () => {})();
    expect(told).toHaveLength(1);
    const forgotten = saves.forget("m");
    expect([told.length, saves.dirty()]).toEqual([0, false]);
    saves.scope("m").hold("m/cena/x", () => lost, () => {})();
    expect(told).toHaveLength(0);
    forgotten.undo();
    expect([told.length, saves.dirty()]).toEqual([1, true]);
    // «m» no es el principio de «mm».
    saves.forget("m");
    saves.scope("mm").hold("mm/cena/x", () => lost, () => {})();
    expect(told).toHaveLength(1);
  });
});
