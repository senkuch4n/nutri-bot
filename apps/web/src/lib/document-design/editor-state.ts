// HU-032a-2 (SDD 8.3): estado puro del editor de diseños (sin React). El shell lo usa con useReducer.
// Historial de deshacer/rehacer (tope 100), coalescencia de tipeo (misma clave dentro de 500 ms = una
// entrada), detección de cambios sin guardar por snapshot JSON y atajos de teclado.
import {
  DOCUMENT_DESIGN_LIMITS,
  canPlaceBlock,
  type BodyBlock,
  type DesignBlock,
  type DesignZone,
  type DocumentDesignV1,
  type ZoneBlock,
} from "@nutri-bot/core/document-design";

export const EDITOR_HISTORY_LIMIT = 100;
export const EDITOR_COALESCE_MS = 500;

type Snapshot = { doc: DocumentDesignV1; name: string };

export type EditorState = {
  doc: DocumentDesignV1;
  name: string;
  selected: { zone: DesignZone; id: string } | null;
  past: Snapshot[];
  future: Snapshot[];
  savedRevision: number;
  /** JSON de lo guardado → dirty = snapshot !== JSON actual. */
  savedSnapshot: string;
  coalesceKey: string | null;
  coalesceAt: number;
};

type Header = DocumentDesignV1["header"];
type Footer = DocumentDesignV1["footer"];
type Theme = DocumentDesignV1["theme"];

/** Lo que se puede cambiar del documento sin tocar bloques (panel "Documento"). */
export type DocumentPatch = {
  page?: { marginsPt?: Partial<DocumentDesignV1["page"]["marginsPt"]> };
  theme?: Partial<Omit<Theme, "fonts">> & { fonts?: Partial<Theme["fonts"]> };
  header?: Partial<Omit<Header, "blocks">>;
  footer?: Partial<Omit<Footer, "blocks">>;
};

export type EditorAction =
  | { type: "addBlock"; zone: DesignZone; block: DesignBlock; index?: number }
  | { type: "moveBlock"; zone: DesignZone; from: number; to: number }
  | { type: "moveBlockBy"; id: string; delta: -1 | 1 }
  /** Suelta un bloque en un hueco: `index` cuenta los bloques de la zona de destino tal como se ven (con el que se mueve). */
  | { type: "placeBlock"; id: string; zone: DesignZone; index: number }
  | { type: "duplicateBlock"; id: string; newId: string }
  | { type: "removeBlock"; id: string }
  | { type: "updateBlock"; id: string; patch: Partial<DesignBlock>; coalesceKey?: string; now: number }
  | { type: "updateDocument"; patch: DocumentPatch; coalesceKey?: string; now: number }
  | { type: "rename"; name: string; now: number }
  | { type: "select"; target: { zone: DesignZone; id: string } | null }
  | { type: "undo" }
  | { type: "redo" }
  /** `saved`: lo que se mandó a guardar (si se siguió editando mientras tanto, eso queda como cambio sin guardar). */
  | { type: "markSaved"; revision: number; saved?: { doc: DocumentDesignV1; name: string } }
  | { type: "reset"; doc: DocumentDesignV1; name: string; revision: number };

const ZONES: readonly DesignZone[] = ["header", "body", "footer"];

function snapshotOf(doc: DocumentDesignV1, name: string): string {
  return JSON.stringify({ doc, name });
}

export function createEditorState(doc: DocumentDesignV1, name: string, revision: number): EditorState {
  return {
    doc,
    name,
    selected: null,
    past: [],
    future: [],
    savedRevision: revision,
    savedSnapshot: snapshotOf(doc, name),
    coalesceKey: null,
    coalesceAt: 0,
  };
}

export function isDirty(s: EditorState): boolean {
  return snapshotOf(s.doc, s.name) !== s.savedSnapshot;
}

/** Texto de la región aria-live al mover un bloque: "Título del plan: posición 2 de 5." */
export function moveAnnouncement(label: string, position: number, total: number): string {
  return `${label}: posición ${position} de ${total}.`;
}

export function zoneBlocks(doc: DocumentDesignV1, zone: DesignZone): readonly DesignBlock[] {
  return zone === "header" ? doc.header.blocks : zone === "footer" ? doc.footer.blocks : doc.body.blocks;
}

export function zoneLimit(zone: DesignZone): number {
  return zone === "body" ? DOCUMENT_DESIGN_LIMITS.maxBodyBlocks : DOCUMENT_DESIGN_LIMITS.maxZoneBlocks;
}

export function findBlock(
  doc: DocumentDesignV1,
  id: string,
): { zone: DesignZone; index: number; block: DesignBlock } | null {
  for (const zone of ZONES) {
    const index = zoneBlocks(doc, zone).findIndex((b) => b.id === id);
    if (index >= 0) return { zone, index, block: zoneBlocks(doc, zone)[index]! };
  }
  return null;
}

/** Devuelve un doc nuevo con la lista de la zona reemplazada (el tipo de la zona lo garantiza canPlaceBlock). */
function withZone(doc: DocumentDesignV1, zone: DesignZone, blocks: DesignBlock[]): DocumentDesignV1 {
  if (zone === "body") return { ...doc, body: { blocks: blocks as BodyBlock[] } };
  if (zone === "header") return { ...doc, header: { ...doc.header, blocks: blocks as ZoneBlock[] } };
  return { ...doc, footer: { ...doc.footer, blocks: blocks as ZoneBlock[] } };
}

function arrayMove<T>(list: readonly T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** Clave de un gesto (agrandar con la manija): todo el gesto es una entrada, aunque se frene a mitad de camino. */
export const gestureKey = (id: string) => `gesture:${id}`;

/** Aplica un cambio que entra al historial. Con la misma clave dentro de 500 ms, se suma a la última entrada. */
function commit(
  s: EditorState,
  next: { doc?: DocumentDesignV1; name?: string; selected?: EditorState["selected"] },
  coalesce?: { key: string | undefined; now: number },
): EditorState {
  const key = coalesce?.key ?? null;
  const now = coalesce?.now ?? 0;
  const merge = key !== null && s.coalesceKey === key && (key.startsWith("gesture:") || now - s.coalesceAt <= EDITOR_COALESCE_MS) && s.past.length > 0;
  const past = merge ? s.past : [...s.past, { doc: s.doc, name: s.name }].slice(-EDITOR_HISTORY_LIMIT);
  return {
    ...s,
    doc: next.doc ?? s.doc,
    name: next.name ?? s.name,
    selected: next.selected !== undefined ? next.selected : s.selected,
    past,
    future: [],
    coalesceKey: key,
    coalesceAt: now,
  };
}

function validSelection(doc: DocumentDesignV1, selected: EditorState["selected"]): EditorState["selected"] {
  if (!selected) return null;
  const found = findBlock(doc, selected.id);
  return found ? { zone: found.zone, id: selected.id } : null;
}

export function editorReducer(s: EditorState, a: EditorAction): EditorState {
  switch (a.type) {
    case "addBlock": {
      if (!canPlaceBlock(a.block.type, a.zone)) return s;
      const list = zoneBlocks(s.doc, a.zone);
      if (list.length >= zoneLimit(a.zone)) return s;
      if (findBlock(s.doc, a.block.id)) return s;
      const index = a.index === undefined ? list.length : Math.max(0, Math.min(a.index, list.length));
      const blocks = [...list];
      blocks.splice(index, 0, a.block);
      return commit(s, { doc: withZone(s.doc, a.zone, blocks), selected: { zone: a.zone, id: a.block.id } });
    }
    case "moveBlock": {
      const list = zoneBlocks(s.doc, a.zone);
      const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < list.length;
      if (a.from === a.to || !inRange(a.from) || !inRange(a.to)) return s;
      return commit(s, { doc: withZone(s.doc, a.zone, arrayMove(list, a.from, a.to)) });
    }
    case "moveBlockBy": {
      const found = findBlock(s.doc, a.id);
      if (!found) return s;
      return editorReducer(s, { type: "moveBlock", zone: found.zone, from: found.index, to: found.index + a.delta });
    }
    case "placeBlock": {
      const found = findBlock(s.doc, a.id);
      if (!found || !canPlaceBlock(found.block.type, a.zone)) return s;
      if (found.zone === a.zone) {
        const to = a.index > found.index ? a.index - 1 : a.index;
        return editorReducer(s, { type: "moveBlock", zone: a.zone, from: found.index, to });
      }
      const list = zoneBlocks(s.doc, a.zone);
      if (list.length >= zoneLimit(a.zone)) return s;
      const without = withZone(s.doc, found.zone, zoneBlocks(s.doc, found.zone).filter((b) => b.id !== a.id));
      const blocks = [...list];
      blocks.splice(Math.max(0, Math.min(a.index, list.length)), 0, found.block);
      return commit(s, { doc: withZone(without, a.zone, blocks), selected: { zone: a.zone, id: a.id } });
    }
    case "duplicateBlock": {
      const found = findBlock(s.doc, a.id);
      if (!found || findBlock(s.doc, a.newId)) return s;
      const list = zoneBlocks(s.doc, found.zone);
      if (list.length >= zoneLimit(found.zone)) return s;
      const blocks = [...list];
      blocks.splice(found.index + 1, 0, { ...structuredClone(found.block), id: a.newId });
      return commit(s, { doc: withZone(s.doc, found.zone, blocks), selected: { zone: found.zone, id: a.newId } });
    }
    case "removeBlock": {
      const found = findBlock(s.doc, a.id);
      if (!found) return s;
      const blocks = zoneBlocks(s.doc, found.zone).filter((b) => b.id !== a.id);
      return commit(s, {
        doc: withZone(s.doc, found.zone, blocks),
        selected: s.selected?.id === a.id ? null : s.selected,
      });
    }
    case "updateBlock": {
      const found = findBlock(s.doc, a.id);
      if (!found) return s;
      const updated = { ...found.block, ...a.patch, id: found.block.id, type: found.block.type } as DesignBlock;
      const blocks = zoneBlocks(s.doc, found.zone).map((b) => (b.id === a.id ? updated : b));
      return commit(s, { doc: withZone(s.doc, found.zone, blocks) }, { key: a.coalesceKey, now: a.now });
    }
    case "updateDocument": {
      const p = a.patch;
      const doc: DocumentDesignV1 = {
        ...s.doc,
        page: p.page?.marginsPt ? { ...s.doc.page, marginsPt: { ...s.doc.page.marginsPt, ...p.page.marginsPt } } : s.doc.page,
        theme: p.theme
          ? { ...s.doc.theme, ...p.theme, fonts: { ...s.doc.theme.fonts, ...(p.theme.fonts ?? {}) } }
          : s.doc.theme,
        header: p.header ? { ...s.doc.header, ...p.header, blocks: s.doc.header.blocks } : s.doc.header,
        footer: p.footer ? { ...s.doc.footer, ...p.footer, blocks: s.doc.footer.blocks } : s.doc.footer,
      };
      return commit(s, { doc }, { key: a.coalesceKey, now: a.now });
    }
    case "rename":
      if (a.name === s.name) return s;
      return commit(s, { name: a.name }, { key: "name", now: a.now });
    case "select":
      return { ...s, selected: a.target };
    case "undo": {
      const prev = s.past[s.past.length - 1];
      if (!prev) return s;
      return {
        ...s,
        doc: prev.doc,
        name: prev.name,
        past: s.past.slice(0, -1),
        future: [...s.future, { doc: s.doc, name: s.name }],
        selected: validSelection(prev.doc, s.selected),
        coalesceKey: null,
      };
    }
    case "redo": {
      const next = s.future[s.future.length - 1];
      if (!next) return s;
      return {
        ...s,
        doc: next.doc,
        name: next.name,
        past: [...s.past, { doc: s.doc, name: s.name }].slice(-EDITOR_HISTORY_LIMIT),
        future: s.future.slice(0, -1),
        selected: validSelection(next.doc, s.selected),
        coalesceKey: null,
      };
    }
    case "markSaved":
      return {
        ...s,
        savedRevision: a.revision,
        savedSnapshot: a.saved ? snapshotOf(a.saved.doc, a.saved.name) : snapshotOf(s.doc, s.name),
        coalesceKey: null,
      };
    case "reset":
      return createEditorState(a.doc, a.name, a.revision);
  }
}

export type EditorShortcut = "undo" | "redo" | "delete" | "duplicate" | "deselect" | "moveUp" | "moveDown";

/**
 * Atajos del editor. Con el foco en un input/textarea/contenteditable no hay atajo (rige el deshacer
 * nativo del campo). `onBlock` = hay un bloque seleccionado y el foco está en el lienzo o en su barra.
 */
export function editorShortcut(
  e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey?: boolean; targetTag: string; targetEditable: boolean },
  onBlock: boolean,
): EditorShortcut | null {
  const tag = e.targetTag.toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select" || e.targetEditable) return null;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.toLowerCase();
  if (mod && key === "z") return e.shiftKey ? "redo" : "undo";
  if (e.ctrlKey && !e.metaKey && key === "y") return "redo";
  if (!onBlock) return null;
  if (mod) return key === "d" && !e.shiftKey && !e.altKey ? "duplicate" : null;
  if (e.key === "Delete" || e.key === "Backspace") return "delete";
  if (e.key === "Escape") return "deselect";
  if (e.altKey && e.key === "ArrowUp") return "moveUp";
  if (e.altKey && e.key === "ArrowDown") return "moveDown";
  return null;
}
