// HU-032a (SDD 13.4): cola de render de PDF (1 en paralelo, 4 esperando, 20 s de espera).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Queue = typeof import("./pdf-render-queue");
let q: Queue;

function deferred<T = string>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
const flush = () => new Promise((r) => setImmediate(r));

beforeEach(async () => {
  vi.resetModules();
  q = await import("./pdf-render-queue");
});
afterEach(() => {
  vi.useRealTimers();
});

describe("runPdfRender", () => {
  it("corre de a uno, en orden de llegada", async () => {
    const order: string[] = [];
    const first = deferred();
    const p1 = q.runPdfRender(async () => {
      order.push("start1");
      return first.promise;
    });
    const p2 = q.runPdfRender(async () => {
      order.push("start2");
      return "dos";
    });
    await flush();
    expect(order).toEqual(["start1"]);
    first.resolve("uno");
    await expect(p1).resolves.toBe("uno");
    await expect(p2).resolves.toBe("dos");
    expect(order).toEqual(["start1", "start2"]);
  });

  it("con 1 corriendo y 4 esperando, el 6º pedido → PdfRenderBusyError", async () => {
    const block = deferred();
    const jobs = [q.runPdfRender(() => block.promise)];
    for (let i = 0; i < 4; i++) jobs.push(q.runPdfRender(async () => `w${i}`));
    await expect(q.runPdfRender(async () => "sexto")).rejects.toBeInstanceOf(q.PdfRenderBusyError);
    block.resolve("ok");
    await expect(Promise.all(jobs)).resolves.toEqual(["ok", "w0", "w1", "w2", "w3"]);
    // Liberada la cola, vuelve a aceptar.
    await expect(q.runPdfRender(async () => "de nuevo")).resolves.toBe("de nuevo");
  });

  it("espera de más de 20 s → PdfRenderBusyError, y el que esperaba no corre", async () => {
    vi.useFakeTimers();
    const block = deferred();
    const running = q.runPdfRender(() => block.promise);
    const late = vi.fn(async () => "tarde");
    const waiting = q.runPdfRender(late);
    const assertion = expect(waiting).rejects.toBeInstanceOf(q.PdfRenderBusyError);
    await vi.advanceTimersByTimeAsync(q.PDF_RENDER_LIMITS.waitTimeoutMs + 1);
    await assertion;
    block.resolve("ok");
    await expect(running).resolves.toBe("ok");
    expect(late).not.toHaveBeenCalled();
  });

  it("un job que falla libera el lugar", async () => {
    await expect(q.runPdfRender(async () => Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    const block = deferred();
    const failing = q.runPdfRender(() => block.promise);
    const next = q.runPdfRender(async () => "siguiente");
    block.reject(new Error("falló"));
    await expect(failing).rejects.toThrow("falló");
    await expect(next).resolves.toBe("siguiente");
  });
});
