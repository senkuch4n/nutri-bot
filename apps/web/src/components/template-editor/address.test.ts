import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTLE_MS, addressWriter } from "./address";

describe("addressWriter", () => {
  let href = "";
  const replace = vi.fn((next: string) => {
    href = next;
  });
  beforeEach(() => {
    vi.useFakeTimers();
    replace.mockClear();
    href = "https://numa.test/plantillas/1?dia=lun";
  });
  afterEach(() => void vi.useRealTimers());

  it("con una flecha apretada escribe donde se queda, no cada paso", () => {
    const { update } = addressWriter(() => href, replace);
    for (const comida of ["a", "b", "c", "d"]) {
      update({ comida, dia: null });
      vi.advanceTimersByTime(30);
    }
    vi.advanceTimersByTime(SETTLE_MS);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(href).toContain("comida=d");
  });

  it("al irse por un link escribe ya lo que estaba esperando, una sola vez; sin nada pendiente, nada", () => {
    const { update, flush } = addressWriter(() => href, replace);
    flush();
    update({ comida: "x", dia: null });
    flush();
    vi.advanceTimersByTime(SETTLE_MS);
    flush();
    expect(replace.mock.calls).toEqual([["https://numa.test/plantillas/1?comida=x"]]);
  });

  it("si ya dice eso no escribe, y al irse de la pantalla tampoco", () => {
    const { update, cancel } = addressWriter(() => href, replace);
    update({ comida: null, dia: "lun" });
    vi.advanceTimersByTime(SETTLE_MS);
    update({ comida: "x", dia: "lun" });
    cancel();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(replace).not.toHaveBeenCalled();
  });

  it("si no se puede escribir todavía, gana lo último que se eligió hasta entonces", () => {
    let free = () => {};
    const { update, cancel } = addressWriter(() => href, replace, (write) => (free = write));
    update({ dia: "mar" });
    vi.advanceTimersByTime(SETTLE_MS + 200);
    update({ dia: "jue" });
    vi.advanceTimersByTime(SETTLE_MS + 200);
    expect(replace).not.toHaveBeenCalled();
    free();
    expect(replace.mock.calls).toEqual([["https://numa.test/plantillas/1?dia=jue"]]);
    // Y si mientras tanto se fue a otro lado, nada.
    update({ dia: "vie" });
    vi.advanceTimersByTime(SETTLE_MS);
    cancel();
    free();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it("lo que deja de estar elegido se va de la dirección", () => {
    const { update } = addressWriter(() => href, replace);
    update({ comida: "x", dia: null });
    vi.advanceTimersByTime(SETTLE_MS);
    expect(href).toBe("https://numa.test/plantillas/1?comida=x");
  });
});
