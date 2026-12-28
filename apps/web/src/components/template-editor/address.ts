/** Cuánto tiene que quedarse quieta la elección para escribirse en la dirección. */
export const SETTLE_MS = 300;

type Params = Record<string, string | null>;

/**
 * Deja lo elegido en la dirección recién cuando se asienta: una sola vez si se pasa rápido por varios. `null` lo saca. Safari admite pocos cambios seguidos
 * del historial y, si se pasa, tira un error. `whenFree`: escribe recién cuando se puede, y lo último que se haya elegido hasta entonces.
 */
export function addressWriter(read: () => string, replace: (href: string) => void, whenFree: (write: () => void) => void = (write) => write()) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: Params | null = null;
  const cancel = () => {
    clearTimeout(timer);
    waiting = null;
  };
  /** Escribe ya lo que estaba esperando. */
  const flush = () => {
    const params = waiting;
    cancel();
    if (params) write(params);
  };
  let queued = false;
  const settle = () => {
    if (queued) return;
    queued = true;
    whenFree(() => {
      queued = false;
      flush();
    });
  };

  function write(params: Params) {
    const url = new URL(read());
    for (const [name, value] of Object.entries(params)) {
      if (value === null) url.searchParams.delete(name);
      else url.searchParams.set(name, value);
    }
    if (url.toString() !== read()) replace(url.toString());
  }

  return {
    cancel,
    flush,
    update(params: Params) {
      cancel();
      waiting = params;
      timer = setTimeout(settle, SETTLE_MS);
    },
  };
}
