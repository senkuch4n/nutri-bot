import "server-only";
// HU-032a (SDD 7.5, P4): el layout de react-pdf es síncrono y bloquea el event loop mientras dibuja
// (≈ 0,7–1 s un plan de 29 páginas). Semáforo por proceso: 1 render a la vez, hasta 4 esperando y
// 20 s de espera máxima; si no hay lugar → PdfRenderBusyError (UI: DESIGN_TEXT.renderBusy). El límite
// es de espera, no de ejecución: un render empezado no se puede cortar. Lo usan la generación del
// plan (diseño y legacy) y la vista previa (032a-2).

export class PdfRenderBusyError extends Error {
  constructor() {
    super("pdf_render:busy");
    this.name = "PdfRenderBusyError";
  }
}

export const PDF_RENDER_LIMITS = { concurrent: 1, waiting: 4, waitTimeoutMs: 20_000 } as const;

type Waiter = { start: () => void; timer: ReturnType<typeof setTimeout> };

let active = 0;
const waiters: Waiter[] = [];

function release(): void {
  const next = waiters.shift();
  if (next) {
    clearTimeout(next.timer);
    next.start(); // el lugar pasa directo al siguiente: `active` no baja
  } else {
    active--;
  }
}

async function run<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } finally {
    release();
  }
}

export function runPdfRender<T>(job: () => Promise<T>): Promise<T> {
  if (active < PDF_RENDER_LIMITS.concurrent) {
    active++;
    return run(job);
  }
  if (waiters.length >= PDF_RENDER_LIMITS.waiting) return Promise.reject(new PdfRenderBusyError());
  return new Promise<T>((resolve, reject) => {
    const waiter: Waiter = {
      start: () => {
        run(job).then(resolve, reject);
      },
      timer: setTimeout(() => {
        const i = waiters.indexOf(waiter);
        if (i >= 0) waiters.splice(i, 1);
        reject(new PdfRenderBusyError());
      }, PDF_RENDER_LIMITS.waitTimeoutMs),
    };
    waiters.push(waiter);
  });
}
