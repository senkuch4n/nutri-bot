/** Cuánto tiene que quedarse quieta la elección para escribirse en la dirección. */
export const SETTLE_MS = 300;

type Params = Record<string, string | null>;

/**
 * Deja la comida y el día elegidos en la dirección recién cuando se asientan: nunca mientras se arrastra, y una sola vez si se pasa
 * rápido por varios. Safari admite pocos cambios seguidos del historial y, si se pasa, tira un error.
 */
export function addressWriter(read: () => string, replace: (href: string) => void) {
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

  function write(params: Params) {
    const url = new URL(read());
    for (const [name, value] of Object.entries(params)) if (value !== null) url.searchParams.set(name, value);
    if (url.toString() !== read()) replace(url.toString());
  }

  return {
    cancel,
    flush,
    update(params: Params, live: boolean) {
      cancel();
      if (live) return;
      waiting = params;
      timer = setTimeout(flush, SETTLE_MS);
    },
  };
}
