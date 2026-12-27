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

  it("arrastrando no escribe nada, por más columnas que cruce; al soltar, una sola vez", () => {
    const { update } = addressWriter(() => href, replace);
    for (let i = 0; i < 200; i += 1) {
      update({ comida: `m${i % 5}`, dia: "lun" }, true);
      vi.advanceTimersByTime(100);
    }
    expect(replace).not.toHaveBeenCalled();
    update({ comida: "m3", dia: "lun" }, false);
    vi.advanceTimersByTime(SETTLE_MS);
    expect(replace.mock.calls).toEqual([["https://numa.test/plantillas/1?dia=lun&comida=m3"]]);
  });

  it("con una flecha apretada escribe donde se queda, no cada paso", () => {
    const { update } = addressWriter(() => href, replace);
    for (const comida of ["a", "b", "c", "d"]) {
      update({ comida, dia: null }, false);
      vi.advanceTimersByTime(30);
    }
    vi.advanceTimersByTime(SETTLE_MS);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(href).toContain("comida=d");
  });

  it("al irse por un link escribe ya lo que estaba esperando, una sola vez; sin nada pendiente, nada", () => {
    const { update, flush } = addressWriter(() => href, replace);
    flush();
    update({ comida: "x", dia: null }, false);
    flush();
    vi.advanceTimersByTime(SETTLE_MS);
    flush();
    expect(replace.mock.calls).toEqual([["https://numa.test/plantillas/1?dia=lun&comida=x"]]);
  });

  it("si ya dice eso no escribe, y al irse de la pantalla tampoco", () => {
    const { update, cancel } = addressWriter(() => href, replace);
    update({ comida: null, dia: "lun" }, false);
    vi.advanceTimersByTime(SETTLE_MS);
    update({ comida: "x", dia: "lun" }, false);
    cancel();
    vi.advanceTimersByTime(SETTLE_MS);
    expect(replace).not.toHaveBeenCalled();
  });
});
