"use client";

// La mesa del lienzo libre: las hojas una abajo de la otra, y todo lo que se hace con el puntero sobre ellas (elegir, mover,
// agrandar, girar, encerrar varios). Cada gesto parte de cómo estaban las cosas al apretar y se deshace de una vez.
import { memo, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from "react";
import { RotateCw } from "lucide-react";
import { FREE_LIST_INDENT, FREE_LIMITS, FREE_PAGE, cleanFreeText, type FreeElement, type FreePage, type FreeText } from "@nutri-bot/core/document-design";
import { addElements, cloneElements, pageOf, replaceElements, roomIn, withGroups, type FreeAction, type FreeState } from "@/lib/free-design/editor";
import {
  boundsOf,
  centerOf,
  intersects,
  moveLineEnd,
  resizeElement,
  resizeMany,
  rotateMany,
  round2,
  snapAngle,
  snapLines,
  snapMove,
  snapResize,
  type Box,
  type Guide,
  type Handle,
  type Point,
} from "@/lib/free-design/geometry";
import { elementLabel } from "@/lib/free-design/presets";
import { cn } from "@/lib/utils";
import { FreeBackgroundView, FreeElementContent, FreeTextView, freeBoxStyle, freeTextStyle, panelAssetSrc } from "./free-page";

export const newFreeId = () => crypto.randomUUID();

/** A cuántos px de pantalla se pega una guía. */
const REACH = 6;
const CM = 2.54 / 72;
const cm = (pt: number) => (pt * CM).toLocaleString("es-AR", { maximumFractionDigits: 1 });

type Live = { guides: Guide[]; note: string | null; marquee: Box | null; moving: boolean };
const STILL: Live = { guides: [], note: null, marquee: null, moving: false };

/** Lo que cada elemento le pide a la mesa. No cambia entre dibujos: así solo se redibuja lo que se mueve. */
type ElementApi = {
  down: (e: ReactPointerEvent, page: string, id: string) => void;
  focus: (page: string, id: string) => void;
  measure: (id: string, h: number) => void;
  write: (id: string, text: string) => void;
  done: (id: string, byKeyboard: boolean) => void;
};

export function FreeStage({ state, dispatch, zoom, editing, onEdit, pagesRef, pageTools }: {
  state: FreeState;
  dispatch: (action: FreeAction) => void;
  zoom: number;
  /** Texto en el que se está escribiendo. */
  editing: string | null;
  onEdit: (id: string | null) => void;
  pagesRef: RefObject<HTMLDivElement | null>;
  /** Lo que va arriba de cada hoja. */
  pageTools: (page: FreePage, index: number) => ReactNode;
}) {
  const [live, setLive] = useState<Live>(STILL);
  const [fonts, setFonts] = useState(0);
  const latest = useRef({ state, zoom, editing, onEdit, dispatch });
  latest.current = { state, zoom, editing, onEdit, dispatch };

  // Al llegar una tipografía el texto puede ocupar otro alto.
  useEffect(() => {
    const bump = () => setFonts((n) => n + 1);
    document.fonts.addEventListener("loadingdone", bump);
    return () => document.fonts.removeEventListener("loadingdone", bump);
  }, []);

  const pageElement = (id: string) => pagesRef.current?.querySelector<HTMLElement>(`[data-free-page="${CSS.escape(id)}"]`) ?? null;
  const pointIn = (page: string, e: { clientX: number; clientY: number }): Point => {
    const rect = pageElement(page)!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / latest.current.zoom, y: (e.clientY - rect.top) / latest.current.zoom };
  };

  /** Sigue al puntero hasta que se suelta. Un temblor de menos de 3 px es un toque, no un arrastre. */
  function follow(e: ReactPointerEvent, page: string, on: { move: (delta: Point, e: PointerEvent, at: Point) => void; end?: (moved: boolean) => void }) {
    const from = pointIn(page, e);
    const start = { x: e.clientX, y: e.clientY };
    let moved = false;
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 3) return;
      moved = true;
      const at = pointIn(page, ev);
      on.move({ x: at.x - from.x, y: at.y - from.y }, ev, at);
    };
    const stop = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setLive(STILL);
      on.end?.(moved);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  const put = (key: string, els: readonly FreeElement[]) => dispatch({ type: "change", key, change: (doc) => replaceElements(doc, els) });

  function moveFrom(e: ReactPointerEvent, pageId: string, ids: readonly string[], end: (moved: boolean) => void) {
    const page = latest.current.state.doc.pages.find(({ id }) => id === pageId)!;
    let moving = page.elements.filter((el) => ids.includes(el.id) && !el.locked);
    if (!moving.length) return follow(e, pageId, { move: () => {}, end });
    const key = newFreeId();
    const copy = e.altKey && roomIn(page, moving.length);
    let copied = false;
    const box = boundsOf(moving);
    const lines = snapLines(copy ? page.elements : page.elements.filter((el) => !ids.includes(el.id)));
    follow(e, pageId, {
      end,
      move: (raw, ev) => {
        if (copy && !copied) {
          copied = true;
          moving = cloneElements(moving, newFreeId);
          const added = moving;
          dispatch({ type: "change", key, change: (doc) => addElements(doc, pageId, added), select: added.map(({ id }) => id) });
        }
        // Con Mayúscula, derecho.
        const delta = ev.shiftKey ? (Math.abs(raw.x) > Math.abs(raw.y) ? { x: raw.x, y: 0 } : { x: 0, y: raw.y }) : raw;
        const snap = ev.metaKey || ev.ctrlKey ? { delta, guides: [] } : snapMove(box, delta, lines, REACH / latest.current.zoom);
        put(key, moving.map((el) => ({ ...el, x: round2(el.x + snap.delta.x), y: round2(el.y + snap.delta.y) })));
        setLive({ ...STILL, guides: snap.guides, moving: true });
      },
    });
  }

  function selection(): { page: FreePage; els: FreeElement[] } {
    const page = pageOf(latest.current.state);
    return { page, els: page.elements.filter((el) => latest.current.state.selected.includes(el.id)) };
  }

  function resizeFrom(e: ReactPointerEvent, handle: Handle) {
    e.preventDefault();
    e.stopPropagation();
    const { page, els } = selection();
    const key = newFreeId();
    const one = els.length === 1 ? els[0]! : null;
    const lines = snapLines(page.elements.filter((el) => !els.includes(el)));
    follow(e, page.id, {
      move: (raw, ev, at) => {
        if (one?.type === "line") {
          const next = moveLineEnd(one, handle.hx as -1 | 1, at, ev.shiftKey);
          put(key, [next]);
          return setLive({ ...STILL, note: `${cm(next.w)} cm`, moving: true });
        }
        const corner = handle.hx !== 0 && handle.hy !== 0;
        const free = !corner || (one !== null && (one.type === "shape" || one.type === "paper") && !ev.shiftKey);
        const snap = one && one.rotation === 0 && free && !ev.metaKey && !ev.ctrlKey ? snapResize(one, handle, raw, lines, REACH / latest.current.zoom) : { delta: raw, guides: [] };
        const next = one ? [resizeElement(one, handle, snap.delta, ev.shiftKey)] : resizeMany(els, handle, raw);
        put(key, next);
        const box = one ? next[0]! : boundsOf(next);
        const note = one?.type === "text" && corner ? `${Math.round((next[0] as FreeText).size)} pt` : `${cm(box.w)} × ${cm(box.h)} cm`;
        setLive({ ...STILL, guides: snap.guides, note, moving: true });
      },
    });
  }

  function rotateFrom(e: ReactPointerEvent) {
    e.preventDefault();
    e.stopPropagation();
    const { page, els } = selection();
    const key = newFreeId();
    const pivot = els.length === 1 ? centerOf(els[0]!) : centerOf(boundsOf(els));
    const angle = (p: Point) => (Math.atan2(p.y - pivot.y, p.x - pivot.x) * 180) / Math.PI;
    const from = angle(pointIn(page.id, e));
    const was = els.length === 1 ? els[0]!.rotation : 0;
    follow(e, page.id, {
      move: (_, ev, at) => {
        const to = snapAngle(was + angle(at) - from, ev.shiftKey);
        put(key, rotateMany(els, to - was));
        setLive({ ...STILL, note: `${Math.round(to)}°`, moving: true });
      },
    });
  }

  function marqueeFrom(e: ReactPointerEvent, pageId: string) {
    const page = latest.current.state.doc.pages.find(({ id }) => id === pageId)!;
    const keep = e.shiftKey ? latest.current.state.selected : [];
    const from = pointIn(pageId, e);
    dispatch({ type: "select", ids: keep, page: pageId });
    if (e.pointerType === "touch") return;
    follow(e, pageId, {
      move: (_, __, at) => {
        const marquee = { x: Math.min(from.x, at.x), y: Math.min(from.y, at.y), w: Math.abs(at.x - from.x), h: Math.abs(at.y - from.y) };
        const inside = page.elements.filter((el) => !el.locked && intersects(boundsOf([el]), marquee)).map(({ id }) => id);
        dispatch({ type: "select", ids: withGroups(page, [...new Set([...keep, ...inside])]) });
        setLive({ ...STILL, marquee });
      },
    });
  }

  const [api] = useState<{ current: ElementApi }>(() => ({ current: null! }));
  api.current = {
    down(e, pageId, id) {
      if (e.button !== 0 || latest.current.editing === id) return;
      e.stopPropagation();
      const { selected, doc } = latest.current.state;
      const page = doc.pages.find((p) => p.id === pageId)!;
      const el = page.elements.find((x) => x.id === id)!;
      const mates = withGroups(page, [id]);
      const already = latest.current.state.page === pageId && selected.includes(id);
      if (e.shiftKey) {
        const ids = already ? selected.filter((x) => !mates.includes(x)) : [...(latest.current.state.page === pageId ? selected : []), ...mates];
        dispatch({ type: "select", ids, page: pageId });
        if (already) return;
        return moveFrom(e, pageId, ids, () => {});
      }
      const ids = already ? selected : mates;
      if (!already) dispatch({ type: "select", ids, page: pageId });
      // Con el dedo, el primer toque elige y desplazar sigue andando.
      if (e.pointerType === "touch" && !already) return;
      moveFrom(e, pageId, ids, (moved) => {
        if (moved || !already) return;
        // Otro toque sobre lo ya elegido entra: del conjunto a uno solo, y de un texto a escribir.
        if (selected.length > 1) dispatch({ type: "select", ids: [id] });
        else if (el.type === "text" && !el.locked) latest.current.onEdit(id);
      });
    },
    focus(page, id) {
      if (!latest.current.state.selected.includes(id)) dispatch({ type: "select", ids: [id], page });
    },
    measure: (id, h) => dispatch({ type: "measure", id, h }),
    write: (id, text) => dispatch({ type: "change", key: `write:${id}`, change: (doc) => replaceElements(doc, doc.pages.flatMap((p) => p.elements).flatMap((el) => (el.id === id && el.type === "text" ? [{ ...el, text }] : []))) }),
    done(id, byKeyboard) {
      const el = latest.current.state.doc.pages.flatMap((p) => p.elements).find((x) => x.id === id);
      latest.current.onEdit(null);
      if (el?.type === "text" && el.text.trim() === "") dispatch({ type: "change", key: `write:${id}`, change: (doc) => ({ ...doc, pages: doc.pages.map((p) => ({ ...p, elements: p.elements.filter((x) => x.id !== id) })) }) });
      else if (byKeyboard) requestAnimationFrame(() => pagesRef.current?.querySelector<HTMLElement>(`[data-free-element="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
    },
  };

  const active = pageOf(state);
  const picked = active.elements.filter((el) => state.selected.includes(el.id));
  return (
    <div
      ref={pagesRef}
      className="mx-auto w-max space-y-6 pb-4"
      style={{ "--px": `${1 / zoom}px` } as CSSProperties}
    >
      {state.doc.pages.map((page, i) => (
        <section key={page.id} aria-label={`Hoja ${i + 1}`}>
          {pageTools(page, i)}
          <div
            className="relative"
            style={{ width: FREE_PAGE.width * zoom, height: FREE_PAGE.height * zoom }}
            onPointerDown={(e) => {
              if (e.button === 0) marqueeFrom(e, page.id);
            }}
          >
            <div
              data-free-page={page.id}
              data-sheet
              className="absolute left-0 top-0 origin-top-left select-none overflow-hidden bg-white shadow-[0_1px_3px_rgb(0_0_0/0.08),0_1rem_3rem_-1rem_rgb(0_0_0/0.25)]"
              style={{ width: FREE_PAGE.width, height: FREE_PAGE.height, transform: `scale(${zoom})` }}
            >
              <PageContent page={page} selected={page.id === active.id ? state.selected : NONE} editing={editing} fonts={fonts} api={api} />
            </div>
            {page.id === active.id ? (
              <Overlay picked={picked} zoom={zoom} live={live} hidden={editing !== null} editingEl={picked.find(({ id }) => id === editing) ?? null} onResize={resizeFrom} onRotate={rotateFrom} />
            ) : null}
          </div>
        </section>
      ))}
    </div>
  );
}

const NONE: readonly string[] = [];

const PageContent = memo(function PageContent({ page, selected, editing, fonts, api }: { page: FreePage; selected: readonly string[]; editing: string | null; fonts: number; api: { current: ElementApi } }) {
  return (
    <>
      <FreeBackgroundView background={page.background} src={panelAssetSrc} />
      {page.elements.map((el) => (
        <ElementNode key={el.id} el={el} page={page.id} selected={selected.includes(el.id)} editing={editing === el.id} fonts={fonts} api={api} />
      ))}
    </>
  );
});

const ElementNode = memo(function ElementNode({ el, page, selected, editing, fonts, api }: { el: FreeElement; page: string; selected: boolean; editing: boolean; fonts: number; api: { current: ElementApi } }) {
  const content = useRef<HTMLDivElement>(null);
  // El alto de un texto sale de lo escrito: se lee sin giro ni zoom.
  useLayoutEffect(() => {
    if (el.type !== "text" || !content.current) return;
    const h = parseFloat(getComputedStyle(content.current).height);
    if (h > 0 && Math.abs(h - el.h) > 0.3) api.current.measure(el.id, h);
  }, [el, fonts, api]);
  return (
    <div
      data-free-element={el.id}
      data-selected={selected || undefined}
      data-locked={el.locked || undefined}
      role={editing ? undefined : "button"}
      tabIndex={editing ? undefined : 0}
      aria-label={editing ? undefined : `${elementLabel(el)}${el.locked ? ", bloqueado" : ""}`}
      aria-pressed={editing ? undefined : selected}
      onPointerDown={(e) => api.current.down(e, page, el.id)}
      onFocus={(e) => {
        if (!editing && e.target === e.currentTarget && e.currentTarget.matches(":focus-visible")) api.current.focus(page, el.id);
      }}
      className={cn("free-element", editing ? "cursor-text" : el.locked ? "cursor-default" : "cursor-move")}
      style={{ ...freeBoxStyle(el), touchAction: selected ? "none" : undefined }}
    >
      {el.type === "text" ? (
        <div ref={content}>{editing ? <Writing el={el} api={api} /> : <FreeTextView el={el} />}</div>
      ) : (
        <FreeElementContent el={el} src={panelAssetSrc} />
      )}
    </div>
  );
});

/** Escribir en el lugar: abajo queda el mismo texto invisible, que da el alto y muestra los puntos o los números. */
function Writing({ el, api }: { el: FreeText; api: { current: ElementApi } }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const byKeyboard = useRef(false);
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    box.focus({ preventScroll: true });
    box.select();
  }, []);
  const { opacity: _opacity, ...style } = freeTextStyle(el);
  return (
    <>
      <FreeTextView el={el} hidden />
      <textarea
        ref={ref}
        aria-label="Texto"
        value={el.text}
        maxLength={FREE_LIMITS.textMax}
        spellCheck
        placeholder="Escribí algo"
        onPointerDown={(e) => e.stopPropagation()}
        onChange={(e) => {
          const box = e.currentTarget;
          const next = cleanFreeText(box.value);
          const caret = cleanFreeText(box.value.slice(0, box.selectionEnd)).length;
          api.current.write(el.id, next);
          if (next !== box.value) requestAnimationFrame(() => box.setSelectionRange(caret, caret));
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
            e.preventDefault();
            e.stopPropagation();
            byKeyboard.current = true;
            e.currentTarget.blur();
          }
        }}
        onBlur={() => {
          // Cambiar de ventana no es terminar.
          if (document.hasFocus() || byKeyboard.current) api.current.done(el.id, byKeyboard.current);
        }}
        className="absolute inset-0 m-0 block size-full resize-none overflow-hidden rounded-none border-0 bg-transparent p-0 outline-none placeholder:text-current placeholder:opacity-40"
        style={{ ...style, width: "100%", paddingLeft: FREE_LIST_INDENT[el.list] * el.size, caretColor: "var(--brand)", userSelect: "text" }}
      />
    </>
  );
}

const CORNERS: readonly Handle[] = [{ hx: -1, hy: -1 }, { hx: 1, hy: -1 }, { hx: 1, hy: 1 }, { hx: -1, hy: 1 }];
const SIDES: readonly Handle[] = [{ hx: 0, hy: -1 }, { hx: 1, hy: 0 }, { hx: 0, hy: 1 }, { hx: -1, hy: 0 }];

/** El cursor acompaña el giro. */
function resizeCursor({ hx, hy }: Handle, rotation: number): string {
  const angle = (Math.atan2(hy, hx) * 180) / Math.PI + rotation;
  return ["ew-resize", "nwse-resize", "ns-resize", "nesw-resize"][((Math.round(angle / 45) % 4) + 4) % 4]!;
}

/** Marco, manijas y guías: van aparte de la hoja, así miden siempre lo mismo y se ven aunque el elemento se salga. */
function Overlay({ picked, zoom, live, hidden, editingEl, onResize, onRotate }: {
  picked: readonly FreeElement[];
  zoom: number;
  live: Live;
  hidden: boolean;
  editingEl: FreeElement | null;
  onResize: (e: ReactPointerEvent, handle: Handle) => void;
  onRotate: (e: ReactPointerEvent) => void;
}) {
  const one = picked.length === 1 ? picked[0]! : null;
  const frame = !picked.length ? null : one ? { ...one } : { ...boundsOf(picked), rotation: 0 };
  const locked = picked.some((el) => el.locked);
  const at = (b: Box & { rotation?: number }): CSSProperties => ({ left: b.x * zoom, top: b.y * zoom, width: b.w * zoom, height: b.h * zoom, transform: b.rotation ? `rotate(${b.rotation}deg)` : undefined });
  const small = frame ? Math.min(frame.w, frame.h) * zoom < 44 : false;
  const handles: readonly Handle[] = !frame || locked ? [] : one?.type === "line" ? [SIDES[1]!, SIDES[3]!] : [
    ...CORNERS,
    ...(one ? SIDES.filter((h) => (one.type === "text" ? h.hy === 0 : (h.hx === 0 ? frame.w : frame.h) * zoom >= 28)) : []),
  ];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[1]">
      {live.guides.map((g, i) => (
        <span key={i} className="free-guide" style={g.axis === "x" ? { left: g.at * zoom, top: 0, bottom: 0, width: 1 } : { top: g.at * zoom, left: 0, right: 0, height: 1 }} />
      ))}
      {live.marquee ? <span className="free-marquee" style={at(live.marquee)} /> : null}
      {picked.length > 1 ? picked.map((el) => <span key={el.id} className="free-frame opacity-60" style={at(el)} />) : null}
      {editingEl ? <span className="free-frame" data-writing style={at(editingEl)} /> : null}
      {frame && !hidden && !live.marquee ? (
        <div className={cn("free-frame", locked && "border-dashed")} style={at(frame)}>
          {live.moving && !live.note
            ? null
            : handles.map((h) => (
                <span
                  key={`${h.hx}${h.hy}`}
                  data-handle={`${h.hx},${h.hy}`}
                  onPointerDown={(e) => {
                    if (e.button === 0) onResize(e, h);
                  }}
                  className={cn("free-handle", h.hx === 0 && "is-wide", h.hy === 0 && one?.type !== "line" && "is-tall")}
                  style={{ left: `${(h.hx + 1) * 50}%`, top: `${(h.hy + 1) * 50}%`, cursor: resizeCursor(h, frame.rotation) }}
                />
              ))}
          {!locked && one?.type !== "line" && !(live.moving && !live.note) ? (
            <span
              data-rotate
              onPointerDown={(e) => {
                if (e.button === 0) onRotate(e);
              }}
              className="free-rotate"
              style={{ top: `calc(100% + ${small ? 1.5 : 1.25}rem)` }}
            >
              <RotateCw className="size-3.5" strokeWidth={2} aria-hidden />
            </span>
          ) : null}
        </div>
      ) : null}
      {live.note && picked.length ? <Note box={boundsOf(picked)} zoom={zoom}>{live.note}</Note> : null}
    </div>
  );
}

function Note({ box, zoom, children }: { box: Box; zoom: number; children: ReactNode }) {
  return (
    <span className="material-float absolute z-[2] -translate-x-1/2 whitespace-nowrap rounded-full !bg-background/95 px-2.5 py-1 text-footnote font-medium tabular-nums" style={{ left: (box.x + box.w / 2) * zoom, top: Math.max(0, box.y * zoom - 40) }}>
      {children}
    </span>
  );
}
