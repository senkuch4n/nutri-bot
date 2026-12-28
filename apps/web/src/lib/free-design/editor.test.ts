import { describe, expect, it } from "vitest";
import { blankFreeDesign, type FreeElement } from "@nutri-bot/core/document-design";
import { addElements, cloneElements, createFreeState, freeReducer, isFreeDirty, mapElements, reorder, savableDesign, withGroups, type FreeAction, type FreeState } from "./editor";
import { alignElements, boundsOf, centerOf, moveLineEnd, normalizeAngle, resizeElement, resizeMany, rotate, rotateMany, snapLines, snapMove } from "./geometry";

const shape = (id: string, over: Partial<FreeElement> = {}) =>
  ({ id, type: "shape", shape: "rect", x: 100, y: 100, w: 100, h: 50, rotation: 0, opacity: 1, fill: "#000000", stroke: null, strokeWidth: 1, radius: 0, ...over }) as FreeElement;
const text = (id: string, value: string) =>
  ({ id, type: "text", text: value, x: 0, y: 0, w: 200, h: 20, rotation: 0, opacity: 1, font: "inter", size: 14, bold: false, underline: false, color: "#000000", align: "left", lineHeight: 1.4, letterSpacing: 0, list: "none" }) as FreeElement;
const PAGE = blankFreeDesign().pages[0]!.id;
const withEls = (...els: FreeElement[]) => createFreeState(addElements(blankFreeDesign(), PAGE, els), "Ficha", 1);
const run = (s: FreeState, ...actions: FreeAction[]) => actions.reduce(freeReducer, s);
const move = (id: string, x: number, key?: string): FreeAction => ({ type: "change", key, change: (d) => mapElements(d, (el) => (el.id === id ? { ...el, x } : el)) });
const ids = (s: FreeState) => s.doc.pages[0]!.elements.map((el) => el.id);

describe("cambios y deshacer", () => {
  it("un gesto entero se deshace de una vez, y dos gestos en dos", () => {
    const s = run(withEls(shape("a")), move("a", 1, "g1"), move("a", 2, "g1"), move("a", 9, "g2"));
    const once = run(s, { type: "undo" });
    expect(once.doc.pages[0]!.elements[0]!.x).toBe(2);
    const twice = run(once, { type: "undo" });
    expect(twice.doc.pages[0]!.elements[0]!.x).toBe(100);
    expect(isFreeDirty(twice)).toBe(false);
    expect(run(twice, { type: "redo" }, { type: "redo" }).doc).toBe(s.doc);
  });

  it("medir un texto no se deshace ni lo da por cambiado", () => {
    const s = run(withEls(text("t", "hola")), { type: "measure", id: "t", h: 40 });
    expect(s.doc.pages[0]!.elements[0]!.h).toBe(40);
    expect(s.past).toHaveLength(0);
    expect(isFreeDirty(s)).toBe(false);
  });

  it("lo elegido desaparece con lo que se borra al deshacer", () => {
    const s = run(withEls(), { type: "change", select: ["n"], change: (d) => addElements(d, PAGE, [shape("n")]) });
    expect(s.selected).toEqual(["n"]);
    expect(run(s, { type: "undo" }).selected).toEqual([]);
  });

  it("si se siguió cambiando mientras guardaba, sigue sin guardar", () => {
    const s = run(withEls(shape("a")), move("a", 1));
    const sent = { doc: s.doc, name: s.name };
    expect(isFreeDirty(run(s, move("a", 5), { type: "markSaved", revision: 2, saved: sent }))).toBe(true);
    expect(isFreeDirty(run(s, { type: "markSaved", revision: 2, saved: sent }))).toBe(false);
  });
});

describe("capas y grupos", () => {
  const s = withEls(shape("a"), shape("b", { group: "g" }), shape("c"), shape("d", { group: "g" }));
  const page = s.doc.pages[0]!;
  it("adelante, atrás y de a un paso", () => {
    const order = (sel: string[], to: Parameters<typeof reorder>[2]) => reorder(page, sel, to).elements.map((el) => el.id).join("");
    expect(ids(s).join("")).toBe("abcd");
    expect([order(["a"], "front"), order(["d"], "back"), order(["a"], "forward"), order(["c"], "backward")]).toEqual(["bcda", "dabc", "bacd", "acbd"]);
    expect(reorder(page, ["d"], "forward")).toBe(page);
  });
  it("elegir uno trae a su grupo, y la copia tiene el suyo", () => {
    expect(withGroups(page, ["d"])).toEqual(["b", "d"]);
    let n = 0;
    const copy = cloneElements([{ ...page.elements[1]!, locked: true }, page.elements[3]!], () => `n${n++}`, 10);
    expect(copy[0]!.group).toBe(copy[1]!.group);
    expect(copy[0]!.group).not.toBe("g");
    expect(copy[0]!.locked).toBeUndefined();
    expect(copy[0]!.x).toBe(110);
  });
  it("un texto vacío no se guarda", () => {
    const { doc } = withEls(text("t", "  "), shape("a"));
    expect(savableDesign(doc).pages[0]!.elements.map((el) => el.id)).toEqual(["a"]);
    expect(savableDesign(s.doc)).toBe(s.doc);
  });
});

describe("tamaño, giro y guías", () => {
  const corner = (el: FreeElement, sx: number, sy: number) => {
    const [c, r] = [centerOf(el), rotate({ x: (sx * el.w) / 2, y: (sy * el.h) / 2 }, el.rotation)];
    return { x: c.x + r.x, y: c.y + r.y };
  };
  it("agrandar uno girado deja quieta la esquina contraria", () => {
    const el = shape("a", { rotation: 30 });
    const next = resizeElement(el, { hx: 1, hy: 1 }, { x: 40, y: 25 });
    expect(next.w).toBeGreaterThan(el.w);
    expect(corner(next, -1, -1).x).toBeCloseTo(corner(el, -1, -1).x, 1);
    expect(corner(next, -1, -1).y).toBeCloseTo(corner(el, -1, -1).y, 1);
  });
  it("la esquina de un texto agranda la letra; el costado, solo la caja", () => {
    const big = resizeElement(text("t", "hola"), { hx: 1, hy: 1 }, { x: 200, y: 20 });
    expect(big).toMatchObject({ size: 28, w: 400 });
    expect(resizeElement(text("t", "hola"), { hx: 1, hy: 0 }, { x: 50, y: 0 })).toMatchObject({ size: 14, w: 250 });
  });
  it("nada queda fuera de lo que se puede guardar", () => {
    expect(resizeElement(shape("a"), { hx: 1, hy: 1 }, { x: -9999, y: -9999 })).toMatchObject({ w: 4, h: 4 });
    const many = resizeMany([shape("a"), text("t", "x")], { hx: 1, hy: 1 }, { x: -9999, y: -9999 });
    expect(many.every((el) => el.w >= 4 && (el.type !== "text" || el.size >= 5))).toBe(true);
  });
  it("girar varios una vuelta entera los deja donde estaban", () => {
    const els = [shape("a"), shape("b", { x: 300 })];
    const back = [90, 90, 90, 90].reduce((all, d) => rotateMany(all, d), els);
    back.forEach((el, i) => expect(el).toMatchObject({ x: els[i]!.x, y: els[i]!.y, rotation: 0 }));
    expect([normalizeAngle(270), normalizeAngle(-190)]).toEqual([-90, 170]);
  });
  it("mover una punta de la línea no corre la otra", () => {
    const line = { x: 0, y: 0, w: 100, h: 2, rotation: 0 };
    expect(moveLineEnd(line, 1, { x: 0, y: 101 }, false)).toMatchObject({ w: 100, rotation: 90 });
  });
  it("se pega al centro de la hoja si pasa cerca", () => {
    const box = { x: 0, y: 0, w: 100, h: 50 };
    const near = snapMove(box, { x: 246, y: 200 }, snapLines([]), 5);
    expect(near.delta.x).toBeCloseTo(247.64);
    expect(near.guides).toHaveLength(1);
    expect(snapMove(box, { x: 150, y: 200 }, snapLines([]), 5).guides).toEqual([]);
  });
  it("uno solo se alinea con la hoja, y un grupo entero también", () => {
    expect(alignElements([shape("a")], "right")[0]!.x).toBeCloseTo(495.28);
    const pair = alignElements([shape("a", { group: "g" }), shape("b", { group: "g", x: 220 })], "left");
    expect(pair.map((el) => el.x)).toEqual([0, 120]);
    expect(boundsOf(alignElements([shape("a"), shape("b", { x: 300 })], "left")).w).toBe(100);
  });
});
