/** Cuánto tiene que quedarse quieta la elección para escribirse en la dirección. */
export const SETTLE_MS = 300;

type Params = Record<string, string | null>;

/**
 * Deja la comida y el día elegidos en la dirección recién cuando se asientan: nunca mientras se arrastra, y una sola vez si se pasa
 * rápido por varios. Safari admite pocos cambios seguidos del historial y, si se pasa, tira un error.
 */
export function addressWriter(read: () => string, replace: (href: string) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => clearTimeout(timer);

  function write(params: Params) {
    const url = new URL(read());
    for (const [name, value] of Object.entries(params)) if (value !== null) url.searchParams.set(name, value);
    if (url.toString() !== read()) replace(url.toString());
  }

  return {
    cancel,
    update(params: Params, live: boolean) {
      cancel();
      if (!live) timer = setTimeout(() => write(params), SETTLE_MS);
    },
  };
}
