// Estado del editor del lienzo libre, sin React. Un cambio es una función del documento; los de un mismo gesto (o de lo
// que se está escribiendo) comparten `key` y se deshacen juntos.
import { FREE_LIMITS, type FreeDesign, type FreeElement, type FreePage } from "@nutri-bot/core/document-design";
import { withSize } from "./geometry";

const HISTORY = 100;

type Snapshot = { doc: FreeDesign; name: string };
export type FreeState = Snapshot & {
  /** Hoja en la que se trabaja. */
  page: string;
  selected: readonly string[];
  past: readonly Snapshot[];
  future: readonly Snapshot[];
  saved: Snapshot;
  savedRevision: number;
  key: string | null;
};

export type FreeAction =
  | { type: "change"; change: (doc: FreeDesign) => FreeDesign; key?: string; select?: readonly string[]; page?: string }
  | { type: "select"; ids: readonly string[]; page?: string }
  | { type: "rename"; name: string }
  /** Alto real de un texto: lo da la pantalla. No es un cambio de la persona: no se deshace ni ensucia. */
  | { type: "measure"; id: string; h: number }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "markSaved"; revision: number; saved: Snapshot }
  | { type: "reset"; doc: FreeDesign; name: string; revision: number };

export function createFreeState(doc: FreeDesign, name: string, revision: number): FreeState {
  return { doc, name, page: doc.pages[0]!.id, selected: [], past: [], future: [], saved: { doc, name }, savedRevision: revision, key: null };
}

export const isFreeDirty = ({ doc, name, saved }: FreeState) => doc !== saved.doc || name !== saved.name;

export const pageOf = ({ doc, page }: Pick<FreeState, "doc" | "page">): FreePage => doc.pages.find(({ id }) => id === page) ?? doc.pages[0]!;

/** Que la hoja y lo elegido existan. */
function settle(s: FreeState): FreeState {
  const page = pageOf(s);
  const ids = new Set(page.elements.map(({ id }) => id));
  const selected = s.selected.filter((id) => ids.has(id));
  return { ...s, page: page.id, selected: selected.length === s.selected.length ? s.selected : selected };
}

export function freeReducer(s: FreeState, a: FreeAction): FreeState {
  const now: Snapshot = { doc: s.doc, name: s.name };
  switch (a.type) {
    case "change": {
      const doc = a.change(s.doc);
      const view = { page: a.page ?? s.page, selected: a.select ?? s.selected };
      if (doc === s.doc) return settle({ ...s, ...view });
      const joined = a.key !== undefined && a.key === s.key;
      return settle({ ...s, ...view, doc, past: joined ? s.past : [...s.past.slice(1 - HISTORY), now], future: [], key: a.key ?? null });
    }
    case "select":
      return settle({ ...s, page: a.page ?? s.page, selected: a.ids, key: null });
    case "rename":
      if (a.name === s.name) return s;
      return { ...s, name: a.name, past: s.key === "name" ? s.past : [...s.past.slice(1 - HISTORY), now], future: [], key: "name" };
    case "measure": {
      const fix = (doc: FreeDesign) =>
        mapElements(doc, (el) => (el.id === a.id && el.type === "text" && Math.abs(el.h - a.h) > 0.3 ? { ...el, ...withSize(el, { hx: 0, hy: 1 }, el.w, a.h) } : el));
      const doc = fix(s.doc);
      if (doc === s.doc) return s;
      return { ...s, doc, saved: s.saved.doc === s.doc ? { ...s.saved, doc } : s.saved };
    }
    case "undo": {
      const last = s.past.at(-1);
      return last ? settle({ ...s, ...last, past: s.past.slice(0, -1), future: [now, ...s.future], key: null }) : s;
    }
    case "redo": {
      const [next, ...future] = s.future;
      return next ? settle({ ...s, ...next, past: [...s.past, now], future, key: null }) : s;
    }
    case "markSaved":
      return { ...s, saved: a.saved, savedRevision: a.revision, key: null };
    case "reset":
      return createFreeState(a.doc, a.name, a.revision);
  }
}

// ─── Cambios ────────────────────────────────────────────────────────────────────

/** Devuelve el mismo documento si nada cambió. */
export function mapElements(doc: FreeDesign, fn: (el: FreeElement) => FreeElement): FreeDesign {
  let any = false;
  const pages = doc.pages.map((page) => {
    let here = false;
    const elements = page.elements.map((el) => {
      const next = fn(el);
      if (next !== el) here = true;
      return next;
    });
    if (!here) return page;
    any = true;
    return { ...page, elements };
  });
  return any ? { ...doc, pages } : doc;
}

/** Pone en su lugar los elementos ya cambiados. */
export function replaceElements(doc: FreeDesign, next: readonly FreeElement[]): FreeDesign {
  const byId = new Map(next.map((el) => [el.id, el]));
  return mapElements(doc, (el) => byId.get(el.id) ?? el);
}

export function updatePage(doc: FreeDesign, id: string, fn: (page: FreePage) => FreePage): FreeDesign {
  return { ...doc, pages: doc.pages.map((page) => (page.id === id ? fn(page) : page)) };
}

export const addElements = (doc: FreeDesign, page: string, els: readonly FreeElement[]) => updatePage(doc, page, (p) => ({ ...p, elements: [...p.elements, ...els] }));
export const removeElements = (doc: FreeDesign, ids: readonly string[]): FreeDesign => ({
  ...doc,
  pages: doc.pages.map((p) => (p.elements.some((el) => ids.includes(el.id)) ? { ...p, elements: p.elements.filter((el) => !ids.includes(el.id)) } : p)),
});

export const roomIn = (page: FreePage, more = 1) => page.elements.length + more <= FREE_LIMITS.maxElementsPerPage;

/** Copias con identidad propia, y sus grupos también. */
export function cloneElements(els: readonly FreeElement[], newId: () => string, by = 0): FreeElement[] {
  const groups = new Map<string, string>();
  return els.map((el) => {
    const copy = { ...el, id: newId(), x: el.x + by, y: el.y + by };
    if (el.group) {
      if (!groups.has(el.group)) groups.set(el.group, newId());
      copy.group = groups.get(el.group);
    }
    delete copy.locked;
    return copy;
  });
}

export type Reorder = "front" | "forward" | "backward" | "back";

/** Cambia qué queda encima de qué. De a un paso, salta al vecino más cercano que no se está moviendo. */
export function reorder(page: FreePage, ids: readonly string[], to: Reorder): FreePage {
  const moving = page.elements.filter((el) => ids.includes(el.id));
  const rest = page.elements.filter((el) => !ids.includes(el.id));
  if (!moving.length || !rest.length) return page;
  const at = page.elements.findIndex((el) => el.id === moving[to === "forward" ? moving.length - 1 : 0]!.id);
  let index = to === "front" ? rest.length : 0;
  if (to === "forward") index = Math.min(rest.length, page.elements.slice(0, at).filter((el) => !ids.includes(el.id)).length + 1);
  if (to === "backward") index = Math.max(0, page.elements.slice(0, at).filter((el) => !ids.includes(el.id)).length - 1);
  const elements = [...rest.slice(0, index), ...moving, ...rest.slice(index)];
  return elements.every((el, i) => el === page.elements[i]) ? page : { ...page, elements };
}

/** Los elegidos y los de sus grupos, en el orden de la hoja. */
export function withGroups(page: FreePage, ids: readonly string[]): string[] {
  const groups = new Set(page.elements.filter((el) => ids.includes(el.id) && el.group).map((el) => el.group));
  return page.elements.filter((el) => ids.includes(el.id) || (el.group && groups.has(el.group))).map(({ id }) => id);
}

/** Un texto sin nada escrito no se guarda. */
export function savableDesign(doc: FreeDesign): FreeDesign {
  const empty = doc.pages.flatMap((p) => p.elements.filter((el) => el.type === "text" && el.text.trim() === "").map(({ id }) => id));
  return empty.length ? removeElements(doc, empty) : doc;
}
