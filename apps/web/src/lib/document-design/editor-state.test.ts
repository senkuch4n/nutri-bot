// HU-032a-2 (SDD 8.3, 13.4): estado puro del editor de diseños.
import { describe, expect, it } from "vitest";
import { blankPlanDesign, createBlock, type DesignBlock, type TextBlock } from "@nutri-bot/core/document-design";
import {
  EDITOR_HISTORY_LIMIT,
  createEditorState,
  editorReducer,
  editorShortcut,
  findBlock,
  gestureKey,
  isDirty,
  moveAnnouncement,
  type EditorAction,
  type EditorState,
} from "./editor-state";

const bid = (n: number) => `block-${String(n).padStart(4, "0")}`;
const text = (n: number, value = `Texto ${n}`): TextBlock => ({ ...(createBlock("text", bid(n)) as TextBlock), text: value });

function run(s: EditorState, ...actions: EditorAction[]): EditorState {
  return actions.reduce(editorReducer, s);
}
const fresh = () => createEditorState(blankPlanDesign(), "Plan verde", 3);
const bodyIds = (s: EditorState) => s.doc.body.blocks.map((b) => b.id);
const textOf = (s: EditorState, id: string) => (findBlock(s.doc, id)?.block as TextBlock).text;

describe("createEditorState", () => {
  it("starts clean, without history or selection", () => {
    const s = fresh();
    expect(isDirty(s)).toBe(false);
    expect(s.past).toEqual([]);
    expect(s.future).toEqual([]);
    expect(s.selected).toBeNull();
    expect(s.savedRevision).toBe(3);
  });
});

describe("Deshacer y rehacer (escenario de la HU)", () => {
  it("3 cambios, 2 deshacer, 1 rehacer → quedan el 1º y el 2º", () => {
    let s = fresh();
    s = run(
      s,
      { type: "addBlock", zone: "body", block: text(1) },
      { type: "addBlock", zone: "body", block: text(2) },
      { type: "addBlock", zone: "body", block: text(3) },
    );
    expect(bodyIds(s)).toEqual([bid(1), bid(2), bid(3)]);
    s = run(s, { type: "undo" }, { type: "undo" });
    expect(bodyIds(s)).toEqual([bid(1)]);
    s = run(s, { type: "redo" });
    expect(bodyIds(s)).toEqual([bid(1), bid(2)]);
    expect(s.future).toHaveLength(1);
  });

  it("a new change after undo discards the redo stack", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) }, { type: "undo" });
    expect(s.future).toHaveLength(1);
    s = run(s, { type: "addBlock", zone: "body", block: text(2) });
    expect(s.future).toEqual([]);
    expect(run(s, { type: "redo" })).toBe(s);
  });

  it("undo and redo with empty stacks are no-ops", () => {
    const s = fresh();
    expect(editorReducer(s, { type: "undo" })).toBe(s);
    expect(editorReducer(s, { type: "redo" })).toBe(s);
  });

  it("undo also restores the name", () => {
    const s = run(fresh(), { type: "rename", name: "Plan azul", now: 0 }, { type: "undo" });
    expect(s.name).toBe("Plan verde");
  });

  it("clears the selection when undo removes the selected block", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) });
    expect(s.selected).toEqual({ zone: "body", id: bid(1) });
    s = run(s, { type: "undo" });
    expect(s.selected).toBeNull();
  });

  it(`keeps at most ${EDITOR_HISTORY_LIMIT} entries`, () => {
    let s = fresh();
    for (let i = 0; i < EDITOR_HISTORY_LIMIT + 5; i++) {
      s = run(s, { type: "updateDocument", patch: { theme: { baseSizePt: i % 2 ? 9 : 11 } }, now: i * 1000 });
    }
    expect(s.past).toHaveLength(EDITOR_HISTORY_LIMIT);
  });
});

describe("coalescencia de tipeo", () => {
  const typed = (s: EditorState, value: string, now: number, key = `text:${bid(1)}`) =>
    editorReducer(s, { type: "updateBlock", id: bid(1), patch: { text: value }, coalesceKey: key, now });

  it("same key within 500 ms is one history entry", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1, "H") });
    const before = s.past.length;
    s = typed(s, "Ho", 1000);
    s = typed(s, "Hol", 1300);
    s = typed(s, "Hola", 1700);
    expect(s.past.length).toBe(before + 1);
    expect(textOf(s, bid(1))).toBe("Hola");
    s = run(s, { type: "undo" });
    expect(textOf(s, bid(1))).toBe("H");
  });

  it("a pause longer than 500 ms or another key starts a new entry", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1, "H") });
    const before = s.past.length;
    s = typed(s, "Ho", 1000);
    s = typed(s, "Hol", 1600);
    s = typed(s, "Hola", 1700, `size:${bid(1)}`);
    expect(s.past.length).toBe(before + 3);
  });

  it("a whole resize gesture is one entry, even with a pause in the middle", () => {
    const start = run(fresh(), { type: "addBlock", zone: "body", block: text(1) });
    const size = (sizePt: number, now: number, gesture = "a"): EditorAction => ({ type: "updateBlock", id: bid(1), patch: { sizePt }, coalesceKey: gestureKey(gesture), now });
    const s = run(start, size(12, 0), size(14, 5_000), size(16, 20_000));
    expect(s.past).toHaveLength(start.past.length + 1);
    expect(run(s, size(18, 20_010, "b")).past).toHaveLength(start.past.length + 2);
  });

  it("an unrelated action breaks the coalescing", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1, "H") });
    s = typed(s, "Ho", 1000);
    s = run(s, { type: "addBlock", zone: "body", block: text(2) });
    const before = s.past.length;
    s = typed(s, "Hol", 1100);
    expect(s.past.length).toBe(before + 1);
  });

  it("rename coalesces too", () => {
    let s = fresh();
    s = run(s, { type: "rename", name: "P", now: 0 }, { type: "rename", name: "Pl", now: 100 }, { type: "rename", name: "Pla", now: 200 });
    expect(s.past).toHaveLength(1);
    expect(s.name).toBe("Pla");
  });

  it("select does not enter the history", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) });
    const past = s.past.length;
    s = run(s, { type: "select", target: null }, { type: "select", target: { zone: "body", id: bid(1) } });
    expect(s.past.length).toBe(past);
  });
});

describe("addBlock", () => {
  it("is a no-op in a zone where the block is not allowed", () => {
    const s = fresh();
    expect(editorReducer(s, { type: "addBlock", zone: "header", block: createBlock("meals", bid(1)) })).toBe(s);
    expect(editorReducer(s, { type: "addBlock", zone: "body", block: createBlock("pageNumber", bid(2)) })).toBe(s);
  });

  it("is a no-op when the zone is full (3 in header)", () => {
    let s = fresh();
    for (const n of [1, 2, 3]) s = run(s, { type: "addBlock", zone: "header", block: createBlock("text", bid(n)) });
    expect(s.doc.header.blocks).toHaveLength(3);
    expect(editorReducer(s, { type: "addBlock", zone: "header", block: createBlock("text", bid(4)) })).toBe(s);
  });

  it("is a no-op when the id already exists", () => {
    const s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) });
    expect(editorReducer(s, { type: "addBlock", zone: "footer", block: createBlock("text", bid(1)) })).toBe(s);
  });

  it("inserts at the given index and selects the block", () => {
    const s = run(
      fresh(),
      { type: "addBlock", zone: "body", block: text(1) },
      { type: "addBlock", zone: "body", block: text(2) },
      { type: "addBlock", zone: "body", block: text(3), index: 1 },
    );
    expect(bodyIds(s)).toEqual([bid(1), bid(3), bid(2)]);
    expect(s.selected).toEqual({ zone: "body", id: bid(3) });
  });
});

describe("mover, duplicar, eliminar", () => {
  const three = () =>
    run(
      fresh(),
      { type: "addBlock", zone: "body", block: text(1) },
      { type: "addBlock", zone: "body", block: text(2) },
      { type: "addBlock", zone: "body", block: text(3) },
    );

  it("moveBlock reorders inside the zone", () => {
    expect(bodyIds(run(three(), { type: "moveBlock", zone: "body", from: 0, to: 2 }))).toEqual([bid(2), bid(3), bid(1)]);
  });

  it("moveBlock with same or out-of-range index is a no-op", () => {
    const s = three();
    expect(editorReducer(s, { type: "moveBlock", zone: "body", from: 1, to: 1 })).toBe(s);
    expect(editorReducer(s, { type: "moveBlock", zone: "body", from: 0, to: 9 })).toBe(s);
  });

  it("moveBlockBy moves one place and stops at the edges", () => {
    const s = three();
    expect(bodyIds(run(s, { type: "moveBlockBy", id: bid(2), delta: -1 }))).toEqual([bid(2), bid(1), bid(3)]);
    expect(editorReducer(s, { type: "moveBlockBy", id: bid(1), delta: -1 })).toBe(s);
    expect(editorReducer(s, { type: "moveBlockBy", id: bid(3), delta: 1 })).toBe(s);
    expect(editorReducer(s, { type: "moveBlockBy", id: "missing-1", delta: 1 })).toBe(s);
  });

  it("placeBlock drops the block in the gap that was marked, counting itself", () => {
    const s = three();
    expect(bodyIds(run(s, { type: "placeBlock", id: bid(1), zone: "body", index: 2 }))).toEqual([bid(2), bid(1), bid(3)]);
    expect(bodyIds(run(s, { type: "placeBlock", id: bid(3), zone: "body", index: 0 }))).toEqual([bid(3), bid(1), bid(2)]);
    expect(editorReducer(s, { type: "placeBlock", id: bid(2), zone: "body", index: 1 })).toBe(s);
    expect(editorReducer(s, { type: "placeBlock", id: bid(2), zone: "body", index: 2 })).toBe(s);
  });

  it("placeBlock moves a block to another zone in one undo step", () => {
    const s = run(three(), { type: "placeBlock", id: bid(2), zone: "header", index: 0 });
    expect(bodyIds(s)).toEqual([bid(1), bid(3)]);
    expect(s.doc.header.blocks.map((b) => b.id)).toEqual([bid(2)]);
    expect(s.selected).toEqual({ zone: "header", id: bid(2) });
    expect(bodyIds(run(s, { type: "undo" }))).toEqual([bid(1), bid(2), bid(3)]);
  });

  it("placeBlock is a no-op where the block is not allowed or does not fit", () => {
    const s = run(three(), { type: "addBlock", zone: "body", block: createBlock("spacer", bid(7)) });
    expect(editorReducer(s, { type: "placeBlock", id: bid(7), zone: "footer", index: 0 })).toBe(s);
    const full = run(
      s,
      { type: "addBlock", zone: "header", block: text(4) },
      { type: "addBlock", zone: "header", block: text(5) },
      { type: "addBlock", zone: "header", block: text(6) },
    );
    expect(editorReducer(full, { type: "placeBlock", id: bid(1), zone: "header", index: 0 })).toBe(full);
    expect(editorReducer(full, { type: "placeBlock", id: "missing-1", zone: "body", index: 0 })).toBe(full);
  });

  it("duplicateBlock inserts a copy with the new id right after", () => {
    const s = run(three(), { type: "duplicateBlock", id: bid(1), newId: bid(9) });
    expect(bodyIds(s)).toEqual([bid(1), bid(9), bid(2), bid(3)]);
    expect(textOf(s, bid(9))).toBe("Texto 1");
    expect(s.selected).toEqual({ zone: "body", id: bid(9) });
  });

  it("duplicateBlock is a no-op when the zone is full", () => {
    let s = fresh();
    for (const n of [1, 2, 3]) s = run(s, { type: "addBlock", zone: "footer", block: createBlock("text", bid(n)) });
    expect(editorReducer(s, { type: "duplicateBlock", id: bid(1), newId: bid(9) })).toBe(s);
  });

  it("removeBlock removes and clears the selection", () => {
    const s = run(three(), { type: "select", target: { zone: "body", id: bid(2) } }, { type: "removeBlock", id: bid(2) });
    expect(bodyIds(s)).toEqual([bid(1), bid(3)]);
    expect(s.selected).toBeNull();
  });
});

describe("updateBlock / updateDocument", () => {
  it("never changes id or type through a patch", () => {
    const s = run(
      fresh(),
      { type: "addBlock", zone: "body", block: text(1) },
      { type: "updateBlock", id: bid(1), patch: { id: "x", type: "spacer", sizePt: 14 } as Partial<DesignBlock>, now: 0 },
    );
    const b = findBlock(s.doc, bid(1))?.block as TextBlock;
    expect(b.type).toBe("text");
    expect(b.sizePt).toBe(14);
  });

  it("updateDocument merges nested settings without touching blocks", () => {
    const s = run(
      fresh(),
      { type: "addBlock", zone: "header", block: createBlock("logo", bid(1)) },
      { type: "updateDocument", patch: { page: { marginsPt: { top: 30 } }, theme: { fonts: { heading: "lora" } }, header: { accentRule: true } }, now: 0 },
    );
    expect(s.doc.page.marginsPt).toEqual({ top: 30, right: 44, bottom: 44, left: 44 });
    expect(s.doc.theme.fonts).toEqual({ body: "inter", heading: "lora" });
    expect(s.doc.header.accentRule).toBe(true);
    expect(s.doc.header.blocks).toHaveLength(1);
  });
});

describe("isDirty", () => {
  it("is false again after markSaved", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) });
    expect(isDirty(s)).toBe(true);
    s = run(s, { type: "markSaved", revision: 4 });
    expect(isDirty(s)).toBe(false);
    expect(s.savedRevision).toBe(4);
  });

  it("edits made while saving stay dirty (markSaved with the sent snapshot)", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) });
    const sent = { doc: s.doc, name: s.name };
    s = run(s, { type: "addBlock", zone: "body", block: text(2) }, { type: "markSaved", revision: 4, saved: sent });
    expect(isDirty(s)).toBe(true);
    expect(run(s, { type: "undo" }).savedRevision).toBe(4);
    expect(isDirty(run(s, { type: "undo" }))).toBe(false);
  });

  it("is false after undoing back to the saved state", () => {
    let s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) }, { type: "markSaved", revision: 4 });
    s = run(s, { type: "addBlock", zone: "body", block: text(2) });
    expect(isDirty(s)).toBe(true);
    s = run(s, { type: "undo" });
    expect(isDirty(s)).toBe(false);
  });

  it("reset replaces everything and is clean", () => {
    const other = blankPlanDesign();
    other.header.accentRule = true;
    const s = run(fresh(), { type: "addBlock", zone: "body", block: text(1) }, { type: "reset", doc: other, name: "Otro", revision: 9 });
    expect(s.doc).toEqual(other);
    expect(s.name).toBe("Otro");
    expect(s.past).toEqual([]);
    expect(isDirty(s)).toBe(false);
    expect(s.savedRevision).toBe(9);
  });
});

describe("moveAnnouncement", () => {
  it("formats the live-region text", () => {
    expect(moveAnnouncement("Título del plan", 2, 5)).toBe("Título del plan: posición 2 de 5.");
  });
});

describe("editorShortcut", () => {
  const ev = (key: string, mods: Partial<{ meta: boolean; ctrl: boolean; shift: boolean }> = {}, target = "div") => ({
    key, metaKey: !!mods.meta, ctrlKey: !!mods.ctrl, shiftKey: !!mods.shift, targetTag: target, targetEditable: false,
  });

  it("maps undo/redo on Mac and Windows", () => {
    expect(editorShortcut(ev("z", { meta: true }), false)).toBe("undo");
    expect(editorShortcut(ev("z", { ctrl: true }), false)).toBe("undo");
    expect(editorShortcut(ev("Z", { meta: true, shift: true }), false)).toBe("redo");
    expect(editorShortcut(ev("y", { ctrl: true }), false)).toBe("redo");
  });

  it("leaves undo to the native field when the focus is in an input or textarea", () => {
    expect(editorShortcut(ev("z", { meta: true }, "input"), false)).toBeNull();
    expect(editorShortcut(ev("z", { meta: true }, "textarea"), false)).toBeNull();
    expect(editorShortcut({ ...ev("z", { meta: true }), targetEditable: true }, false)).toBeNull();
  });

  it("deletes only with a selection and the focus on the canvas", () => {
    expect(editorShortcut(ev("Delete"), true)).toBe("delete");
    expect(editorShortcut(ev("Backspace"), true)).toBe("delete");
    expect(editorShortcut(ev("Delete"), false)).toBeNull();
    expect(editorShortcut(ev("Backspace", {}, "input"), true)).toBeNull();
  });

  it("duplicates, moves and deselects the selected block", () => {
    expect(editorShortcut(ev("d", { meta: true }), true)).toBe("duplicate");
    expect(editorShortcut(ev("d", { ctrl: true }), true)).toBe("duplicate");
    expect(editorShortcut({ ...ev("ArrowUp"), altKey: true }, true)).toBe("moveUp");
    expect(editorShortcut({ ...ev("ArrowDown"), altKey: true }, true)).toBe("moveDown");
    expect(editorShortcut(ev("Escape"), true)).toBe("deselect");
    expect(editorShortcut(ev("d", { meta: true }), false)).toBeNull();
    expect(editorShortcut(ev("ArrowUp"), true)).toBeNull();
    expect(editorShortcut(ev("Escape", {}, "textarea"), true)).toBeNull();
  });
});
