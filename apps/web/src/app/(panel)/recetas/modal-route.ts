/** Si se puede cerrar: sin preguntar, preguntando, o todavía no porque se está guardando. */
export type ModalGuard = "clean" | "dirty" | "saving";

interface Options {
  /** La dirección del modal. La entrada de atrás es siempre la pantalla que está debajo. */
  path: string;
  /** Lo que tarda en irse: la dirección cambia recién ahí. */
  closeMs: () => number;
  show: (open: boolean) => void;
  push: (href: string) => void;
  replace: (href: string) => void;
  /** Un paso en el historial. */
  go: (delta: 1 | -1) => void;
  guard: () => ModalGuard;
  /** ¿Salir y perder los cambios? */
  confirm: () => Promise<boolean>;
}

/**
 * Un modal con dirección propia que no espera al router: se abre y se cierra en el acto, y la dirección lo acompaña. Con el Atrás del
 * navegador es al revés, la dirección ya cambió: cierra con la misma animación o, si hay cambios, vuelve a ella y pregunta.
 */
export function createModalRoute({ path, closeMs, show, push, replace, go, guard, confirm }: Options) {
  /** La dirección es la del modal, según el router. */
  let there = false;
  let open = false;
  /** Se pidió ir a la dirección del modal y todavía no llegó. */
  let coming = false;
  /** Se pidió salir de ella y todavía no llegó. */
  let leaving = false;
  let asking = false;
  /** Yéndose: hacia dónde, si no es a la pantalla de atrás. */
  let exit: { timer: ReturnType<typeof setTimeout>; target?: string } | null = null;

  function stay() {
    if (exit) clearTimeout(exit.timer);
    exit = null;
    open = true;
    show(true);
  }

  function shut(target?: string) {
    open = false;
    show(false);
    const timer = setTimeout(() => {
      exit = null;
      if (coming) return;
      leaving = true;
      if (target) replace(target);
      else go(-1);
    }, closeMs());
    exit = { timer, target };
  }

  async function close() {
    if (!open || asking || guard() === "saving") return;
    if (guard() === "dirty") {
      asking = true;
      const leave = await confirm();
      asking = false;
      if (!leave || !open) return;
    }
    shut();
  }

  return {
    open() {
      stay();
      if (there || coming) return;
      coming = true;
      push(path);
    },
    close,
    /** Se cierra sin preguntar y va a otra dirección, que ocupa el lugar de la del modal. */
    leaveTo(target: string) {
      if (open) shut(target);
    },
    /** El router cambió de dirección. */
    arrived(now: boolean) {
      if (now === there) return;
      there = now;
      if (now) {
        const asked = coming;
        coming = false;
        if (!asked) stay();
        else if (!open && !exit) {
          // Se cerró antes de que llegara.
          leaving = true;
          go(-1);
        }
        return;
      }
      if (leaving) {
        leaving = false;
        // Se lo volvió a abrir mientras se iba.
        if (open) {
          coming = true;
          push(path);
        }
        return;
      }
      if (open && guard() !== "clean") {
        coming = true;
        go(1);
        void close();
      } else if (open) {
        open = false;
        show(false);
      } else if (exit) {
        // Atrás a mitad del cierre: ya no queda nada que deshacer.
        clearTimeout(exit.timer);
        if (exit.target) push(exit.target);
        exit = null;
      }
    },
  };
}
