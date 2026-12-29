import type { SaveResult, SaveScope, TrackSave, Unsent } from "@/lib/track-save";

export type SaveState = "idle" | "saving" | "saved" | "failed";
export const SAVE_ERROR = "No se pudo guardar. Probá de nuevo.";
/** Lo que se tarda en guardar solo, desde la última tecla. */
const PAUSE_MS = 900;
/** Cuánto queda a la vista una falla que no dejó nada pendiente: el cambio ya volvió atrás y su aviso lo explicó. */
const FAILED_MS = 6000;

/** Lo que quedó sin guardar y ya no está en la pantalla. */
export interface Lost {
  id: string;
  text: string;
  why: string;
  action: { label: string; run: () => void };
  discard: () => void;
}
interface Voice {
  tell: (lost: Lost) => void;
  hush: (id: string) => void;
}

type Texts = Record<string, string>;
/** Textos que se guardan solos y juntos. */
export interface DraftRules<V extends Texts> {
  /** Por qué no se puede guardar; los que no están en la lista se pueden. */
  problems: (value: V) => Partial<V>;
  send: (value: V) => Promise<SaveResult>;
  /** Qué se pierde: `value` es lo escrito, `fields` lo que no se guardó. */
  lost: (value: V, fields: readonly (keyof V)[], saved: V) => string;
  /** Lo abre para corregirlo; sin esto, como un menú de Plantillas. */
  open?: () => void;
}
export interface DraftView<V extends Texts> {
  value: V;
  problems: Partial<Record<keyof V, string>>;
}

const errorOf = (result: { ok: boolean; error?: string }) => (result.ok ? null : (result.error ?? SAVE_ERROR));
const caught = <T extends { ok: boolean }>(saving: Promise<T>) => saving.catch(() => ({ ok: false, error: SAVE_ERROR }) as unknown as T);

/**
 * El único que sabe qué se escribió y no se guardó, qué está en camino y qué falló, de cada menú. Todo lo que puede sacar a la profesional
 * de donde está (Listo, otro menú, un link, Atrás, cerrar la pestaña) pasa por acá. La regla: lo escrito está guardado, o sigue en la
 * pantalla, o se dice qué no se guardó y se puede recuperar.
 *
 * Vive fuera de React y de la pantalla: sigue contando cuando ella ya se fue, y lo que avisa adentro de una transición se ve enseguida.
 */
export function createSaves({ tell, hush }: Voice) {
  const listeners = new Set<() => void>();
  const say = () => {
    for (const listener of listeners) listener();
  };
  /** De cada menú: cuánto está en camino y cómo terminó lo último. */
  const tallies = new Map<string, { inFlight: number; failed: boolean; last: SaveState; fade?: ReturnType<typeof setTimeout> }>();
  const tallyOf = (menu: string) => {
    if (!tallies.has(menu)) tallies.set(menu, { inFlight: 0, failed: false, last: "idle" });
    return tallies.get(menu)!;
  };
  let inFlight = 0;
  let failed = false;
  let waiting: ((ok: boolean) => void)[] = [];

  // Las claves empiezan con el menú: "<menú>/<comida>/…".
  const menuOf = (key: string) => key.split("/")[0]!;
  const under = (key: string, prefix: string) => key === prefix || key.startsWith(`${prefix}/`);
  /** Lo que se borró, o se está borrando: de eso ya no hay nada que guardar ni que avisar. */
  const gone = new Set<string>();
  const isGone = (key: string) => [...gone].some((prefix) => under(key, prefix));

  interface AnyDraft {
    dirty: () => boolean;
    failed: () => boolean;
    invalid: () => boolean;
    flush: () => void;
    show: () => void;
    /** Saca su aviso, o lo vuelve a dar si hace falta. */
    quiet: () => void;
    settle: () => void;
  }
  const drafts = new Map<string, AnyDraft>();
  const held = new Map<string, { peek: () => Unsent | null; show: () => void; sending: boolean; error: string | null }>();
  const orphans = new Map<string, { key: string; lost: Lost }>();
  let count = 0;
  /** Cada aviso lleva su propio id: con uno repetido, el que se está yendo se lleva al nuevo. */
  const nextId = () => `sin-guardar-${(count += 1)}`;

  /** `owned`: si falla, lo cuenta quien lo escribió (un borrador, un formulario) mientras siga sin guardar. */
  async function track<T extends { ok: boolean }>(menu: string, saving: Promise<T>, owned = false): Promise<T> {
    const tally = tallyOf(menu);
    clearTimeout(tally.fade);
    if (inFlight++ === 0) failed = false;
    if (tally.inFlight++ === 0) tally.failed = false;
    say();
    // Sin conexión la action tira: se vuelve un error más, para no perder la pantalla ni lo escrito.
    const result = await caught(saving);
    if (!result.ok) failed = true;
    if (!result.ok && !owned) tally.failed = true;
    inFlight -= 1;
    tally.inFlight -= 1;
    if (tally.inFlight === 0) {
      tally.last = tally.failed ? "failed" : result.ok ? "saved" : "idle";
      if (tally.failed) {
        tally.fade = setTimeout(() => {
          tally.last = "idle";
          say();
        }, FAILED_MS);
      }
    }
    say();
    // Después de que quien lo guardó se entere: así lo que ya se mandó no cuenta como escrito.
    if (inFlight === 0) setTimeout(release);
    return result;
  }
  function release() {
    if (inFlight > 0) return;
    const ready = waiting;
    waiting = [];
    for (const then of ready) then(!failed);
  }
  /** Cuando no quede nada en camino; ya, si no hay nada. Recibe si se guardó todo. */
  function whenSaved(then: (ok: boolean) => void) {
    if (inFlight === 0) then(true);
    else waiting.push(then);
  }

  /** Un envío que falló, o quedó sin mandar, cuando su formulario ya no está. */
  function orphan(key: string, unsent: Unsent, why: string, label = "Reintentar") {
    if (isGone(key)) return;
    const id = nextId();
    const drop = () => {
      orphans.delete(id);
      hush(id);
      say();
    };
    const retry = () => {
      hush(id);
      void track(menuOf(key), unsent.send(), true).then((result) => {
        drop();
        const error = errorOf(result);
        if (error) orphan(key, unsent, error);
      });
    };
    const lost = { id, text: unsent.lost, why, action: { label, run: retry }, discard: drop };
    orphans.set(id, { key, lost });
    tell(lost);
    say();
  }

  function hold(key: string, peek: () => Unsent | null, show: () => void) {
    const entry = { peek, show, sending: false, error: null as string | null };
    held.set(key, entry);
    return () => {
      if (held.get(key) === entry) held.delete(key);
      const unsent = entry.sending ? null : peek();
      if (unsent) orphan(key, unsent, entry.error ?? "Quedó a medio hacer. Todavía estás a tiempo.", entry.error ? undefined : unsent.action);
      say();
    };
  }
  async function send(key: string, unsent: Unsent): Promise<SaveResult> {
    const entry = held.get(key);
    if (entry) entry.sending = true;
    const result = await track(menuOf(key), unsent.send(), true);
    if (entry) entry.sending = false;
    const error = errorOf(result);
    if (entry) entry.error = error;
    // Si el formulario sigue abierto lo dice él, con lo escrito todavía ahí.
    if (error && !(entry && held.get(key) === entry && entry.peek())) orphan(key, unsent, error);
    say();
    return error ? { ok: false, error } : { ok: true };
  }

  /** Textos que se guardan solos. El mismo borrador vuelve a quien lo pida mientras tenga algo sin guardar. */
  function draft<V extends Texts>(key: string, stored: V, rules: DraftRules<V>) {
    const existing = drafts.get(key) as ReturnType<typeof create> | undefined;
    return existing ?? create();

    function create() {
      const fields = Object.keys(stored) as (keyof V)[];
      const clean = (value: V) => Object.fromEntries(fields.map((f) => [f, value[f]!.trim()])) as V;
      let value = stored;
      /** Lo que tiene el servidor. */
      let base = clean(stored);
      let sending: V | null = null;
      let error: string | null = null;
      /** Lo que no se puede guardar se dice al terminar de escribir, no a medio camino. */
      let checked = false;
      let pause: ReturnType<typeof setTimeout> | undefined;
      let show: (() => void) | null = null;
      let told: string | null = null;
      let view: DraftView<V> = { value, problems: {} };

      const unsaved = () => fields.filter((f) => value[f]!.trim() !== base[f]);
      const invalid = () => rules.problems(clean(value));
      /** Lo escrito, y en lo que no se puede guardar, lo último que valía. */
      const sendable = () => {
        const wrong = invalid();
        return Object.fromEntries(fields.map((f) => [f, wrong[f] === undefined ? value[f]!.trim() : base[f]])) as V;
      };
      const equal = (a: V, b: V) => fields.every((f) => a[f] === b[f]);
      const update = () => {
        const wrong: Partial<V> = checked ? invalid() : {};
        const problems: Partial<Record<keyof V, string>> = {};
        for (const f of unsaved()) {
          const problem = wrong[f] ?? (error ? "No se guardó. Tocá Listo para probar de nuevo." : undefined);
          if (problem) problems[f] = problem;
        }
        view = { value, problems };
        say();
      };
      const quiet = () => {
        if (told) hush(told);
        told = null;
      };
      const drop = () => {
        clearTimeout(pause);
        if (drafts.get(key) === (self as unknown)) drafts.delete(key);
        quiet();
        say();
      };
      /** Sin nadie que lo muestre: se dice qué falta, o se olvida si ya está todo. */
      const settle = () => {
        if (show || sending) return;
        const fieldsLeft = unsaved();
        if (fieldsLeft.length === 0 || isGone(key)) return drop();
        const why = Object.values(invalid())[0] as string | undefined;
        quiet();
        told = nextId();
        tell({
          id: told,
          text: rules.lost(clean(value), fieldsLeft, base),
          why: error ?? why ?? SAVE_ERROR,
          action: error ? { label: "Reintentar", run: flush } : { label: "Corregir", run: () => (rules.open ? rules.open() : api.open(menuOf(key))) },
          discard: drop,
        });
      };

      function flush() {
        clearTimeout(pause);
        checked = true;
        if (sending || isGone(key)) return update();
        const next = sendable();
        if (equal(next, base)) {
          error = null;
          update();
          return settle();
        }
        sending = next;
        void track(menuOf(key), rules.send(next), true).then((result) => {
          sending = null;
          error = errorOf(result);
          if (!error) base = next;
          // Se siguió escribiendo mientras se guardaba.
          if (!error && !equal(sendable(), base)) return flush();
          update();
          settle();
        });
        update();
      }

      const self = {
        get: () => view,
        subscribe,
        write(field: keyof V, text: string) {
          value = { ...value, [field]: text };
          checked = checked && Object.keys(invalid()).length > 0;
          clearTimeout(pause);
          if (unsaved().length > 0) pause = setTimeout(flush, PAUSE_MS);
          update();
        },
        /** Saca los espacios de más y vuelve a mostrar lo guardado donde quedó en blanco algo que no puede estarlo. */
        tidy(field: keyof V, blank: boolean) {
          value = { ...value, [field]: value[field]!.trim() || (blank ? "" : base[field]!) };
          flush();
        },
        /** Llegó otra versión del servidor: se muestra donde acá no hay nada a medio escribir. */
        adopt(incoming: V) {
          const next = clean(incoming);
          const untouched = fields.filter((f) => value[f]!.trim() === base[f]);
          if (sending) return;
          value = { ...value, ...Object.fromEntries(untouched.filter((f) => value[f]!.trim() !== next[f]).map((f) => [f, next[f]])) };
          base = next;
          update();
        },
        attach(onShow: () => void) {
          show = onShow;
          drafts.set(key, self);
          quiet();
          if (unsaved().length > 0) {
            checked = true;
            update();
          }
          return () => {
            if (show !== onShow) return;
            show = null;
            flush();
            settle();
          };
        },
        saved: (field: keyof V) => base[field]!,
        isValid: (field: keyof V) => invalid()[field] === undefined,
        flush,
        dirty: () => unsaved().length > 0 || sending !== null,
        failed: () => error !== null,
        invalid: () => Object.keys(invalid()).length > 0,
        show: () => show?.(),
        quiet,
        settle,
      };
      return self;
    }
  }

  const of = <T>(entries: Map<string, T>, menu: string) => [...entries].filter(([key]) => under(key, menu) && !isGone(key)).map(([, entry]) => entry);
  /** Lo primero que no se puede dejar así: un texto que no se guardó, o algo escrito sin mandar. */
  const blocker = (menu: string) =>
    of(drafts, menu).find((entry) => entry.invalid() || entry.failed()) ?? of(held, menu).find((entry) => !entry.sending && entry.peek() !== null);
  const flush = () => {
    for (const [key, entry] of drafts) if (!isGone(key)) entry.flush();
  };
  const dirty = () =>
    inFlight > 0 ||
    [...drafts].some(([key, entry]) => !isGone(key) && entry.dirty()) ||
    [...held].some(([key, entry]) => !isGone(key) && (entry.sending || entry.peek() !== null)) ||
    [...orphans.values()].some(({ key }) => !isGone(key));

  function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }

  const api = {
    /** Abre un menú para corregir lo que quedó mal; lo pone la pantalla. */
    open: (() => {}) as (menu: string) => void,
    subscribe,
    saving: () => inFlight > 0,
    whenSaved,
    dirty,
    flush,
    draft,
    status(menu: string): SaveState {
      const { inFlight: going, last } = tallies.get(menu) ?? { inFlight: 0, last: "idle" as const };
      if (going > 0) return "saving";
      const isLeft = of(drafts, menu).some((entry) => entry.failed() && entry.dirty()) || of(held, menu).some((entry) => entry.error !== null && entry.peek() !== null);
      if (isLeft || [...orphans.values()].some(({ key }) => under(key, menu) && !isGone(key))) return "failed";
      return last;
    },
    /** Trae a la vista lo que no se guardó. */
    show: (menu: string) => blocker(menu)?.show(),
    scope: (menu: string): SaveScope => ({ track: ((saving) => track(menu, saving)) as TrackSave, hold, send }),
    /** Listo: guarda lo pendiente y dice si se puede seguir. Si no, muestra qué falta. */
    finish(menu: string, then: (ok: boolean) => void) {
      for (const entry of of(drafts, menu)) entry.flush();
      const wrong = of(drafts, menu).find((entry) => entry.invalid()) ?? of(held, menu).find((entry) => !entry.sending && entry.peek() !== null);
      if (wrong) {
        wrong.show();
        return then(false);
      }
      whenSaved((ok) => {
        const left = blocker(menu);
        left?.show();
        then(ok && !left);
      });
    },
    /** Se borra un menú o una comida: lo suyo deja de importar. `undo` si al final no se borró. */
    forget(prefix: string) {
      gone.add(prefix);
      for (const [id, { key }] of orphans) if (under(key, prefix)) hush(id);
      for (const [key, entry] of drafts) if (under(key, prefix)) entry.quiet();
      say();
      return {
        undo() {
          gone.delete(prefix);
          for (const { key, lost } of orphans.values()) if (under(key, prefix)) tell(lost);
          for (const [key, entry] of drafts) if (under(key, prefix)) entry.settle();
          say();
        },
      };
    },
  };
  return api;
}
export type Saves = ReturnType<typeof createSaves>;
