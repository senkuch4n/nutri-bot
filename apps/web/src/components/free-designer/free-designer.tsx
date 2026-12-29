"use client";

// Editor del lienzo libre: a la izquierda lo que se agrega, la hoja y las capas; en el medio las hojas, donde todo se mueve
// a mano; arriba, la barra de lo elegido. Estado puro en lib/free-design/editor.ts. Comparte con el editor de planes el
// guardado, el zoom, las imágenes y la vista previa.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { m } from "motion/react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import { FREE_LIMITS, FREE_PAGE, blankFreePage, cleanFreeText, designContentFits, type FreeDesign, type FreeElement, type FreePage, type HexColor } from "@nutri-bot/core/document-design";
import type { DesignRecipe } from "@/app/(panel)/plantillas/disenos/actions";
import { BrandSurface } from "@/components/brand-surface";
import type { LibraryDragData } from "@/components/document-designer/block-library";
import type { CanvasAsset, CanvasBranding } from "@/components/document-designer/canvas-blocks";
import { SelectionBar, SmallScreen, useIsWide } from "@/components/document-designer/designer-shell";
import { DesignerTopbar, ZoomPill } from "@/components/document-designer/designer-topbar";
import { ImageLibrary, useImageUpload } from "@/components/document-designer/image-library";
import { usePdfPreview } from "@/components/document-designer/preview-dialog";
import { ToolButton } from "@/components/document-designer/property-controls";
import { useDesignSave } from "@/components/document-designer/use-design-save";
import { useSheetZoom } from "@/components/document-designer/use-sheet-zoom";
import { SegmentedControl } from "@/components/segmented-control";
import { Button } from "@/components/ui";
import {
  addElements, cloneElements, createFreeState, freeReducer, isFreeDirty, mapElements, pageOf, removeElements, reorder, replaceElements, roomIn, savableDesign, updatePage, withGroups, type Reorder,
} from "@/lib/free-design/editor";
import { FREE_FONTS } from "@/lib/free-design/fonts";
import { alignElements, round2, type AlignTo, type Point } from "@/lib/free-design/geometry";
import { TEXT_PRESETS, elementLabel, imageDraft, type FreeDraft } from "@/lib/free-design/presets";
import { screenMeasure } from "@/lib/free-design/measure-text";
import { recipeSheet, type SheetPhoto, type SheetRecipe } from "@/lib/free-design/recipe-sheet";
import { springs } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { DEFAULT_PDF_ACCENT } from "@/lib/pdf-theme";
import { panelAssetSrc } from "./free-page";
import { AddPanel, DraftPreview, LayersPanel, PagePanel, type FreeDragData } from "./free-panels";
import { FreeStage, newFreeId } from "./free-stage";
import { FreeToolbar, designColors } from "./free-toolbar";
import "@/components/document-designer/designer.css";
import "./free-designer.css";

const TABS = [
  { value: "add", label: "Agregar" },
  { value: "images", label: "Fotos" },
  { value: "page", label: "Hoja" },
  { value: "layers", label: "Capas" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export type FreeInitial = { id: string; name: string; revision: number; content: FreeDesign };
type Props = { design: FreeInitial; assets: CanvasAsset[]; branding: Pick<CanvasBranding, "accentColor"> };
type Place = { page: string; at: Point };

const FULL = "Esta hoja ya tiene el máximo de elementos.";
const SILENT = {
  announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
  screenReaderInstructions: { draggable: "" },
};

export function FreeDesigner(props: Props) {
  return useIsWide() ? <Editor {...props} /> : <SmallScreen design={props.design} />;
}

function Editor({ design, assets: initialAssets, branding }: Props) {
  const preview = usePdfPreview();
  const [state, dispatch] = useReducer(freeReducer, design, (d) => createFreeState(d.content, d.name, d.revision));
  const [assets, setAssets] = useState(initialAssets);
  const [tab, setTab] = useState<Tab>("add");
  const [editing, setEditing] = useState<string | null>(null);
  const [announcement, announce] = useState("");
  const [dragged, setDragged] = useState<FreeDragData | (LibraryDragData & { kind: "image" }) | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const { zoom, setZoom, fit } = useSheetZoom(areaRef, pagesRef);

  const accent = (branding.accentColor || DEFAULT_PDF_ACCENT).toUpperCase() as HexColor;
  const colors = useMemo(() => designColors(state.doc, accent), [state.doc, accent]);
  const page = pageOf(state);
  const pageIndex = state.doc.pages.indexOf(page);
  const picked = page.elements.filter((el) => state.selected.includes(el.id));
  const usedIds = useMemo(() => new Set(state.doc.pages.flatMap((p) => [p.background.assetId ?? "", ...p.elements.map((el) => (el.type === "image" ? el.assetId : ""))])), [state.doc]);

  const saving = useDesignSave({
    design,
    doc: state.doc,
    name: state.name,
    revision: state.savedRevision,
    dirty: isFreeDirty(state),
    prepare: savableDesign,
    check: (doc) => (designContentFits(doc) ? null : "El diseño quedó muy pesado para guardarlo. Probá con menos elementos o repartilo en dos."),
    onSaved: (revision, saved) => dispatch({ type: "markSaved", revision, saved }),
    onReload: ({ content, name, revision }) => dispatch({ type: "reset", doc: content, name, revision }),
  });

  // ─── Agregar ─────────────────────────────────────────────────────────────────
  const pageRects = useCallback(() => [...(pagesRef.current?.querySelectorAll<HTMLElement>("[data-free-page]") ?? [])].map((el) => ({ id: el.dataset.freePage!, rect: el.getBoundingClientRect() })), []);

  /** El medio de lo que se ve de la hoja en la que se está trabajando. */
  function visiblePlace(): Place {
    const area = areaRef.current!.getBoundingClientRect();
    const seen = (r: DOMRect) => Math.max(0, Math.min(r.bottom, area.bottom) - Math.max(r.top, area.top));
    const rects = pageRects();
    const active = rects.find(({ id }) => id === latest.current.state.page);
    const { id, rect } = active && seen(active.rect) > 80 ? active : rects.reduce((a, b) => (seen(b.rect) > seen(a.rect) ? b : a));
    const top = Math.max(rect.top, area.top + 64);
    const bottom = Math.min(rect.bottom, area.bottom);
    return { page: id, at: { x: FREE_PAGE.width / 2, y: ((top + Math.max(top, bottom)) / 2 - rect.top) / zoom } };
  }
  function placeAt(x: number, y: number): Place | null {
    const hit = pageRects().find(({ rect }) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
    return hit ? { page: hit.id, at: { x: (x - hit.rect.left) / zoom, y: (y - hit.rect.top) / zoom } } : null;
  }

  function add(draft: FreeDraft, place: Place = visiblePlace(), dropped = false) {
    const { doc } = latest.current.state;
    const target = doc.pages.find(({ id }) => id === place.page)!;
    if (!roomIn(target)) return notify.error(FULL);
    let { x, y } = { x: place.at.x - draft.w / 2, y: place.at.y - draft.h / 2 };
    // Tocar varias veces no las apila una justo encima de la otra.
    while (!dropped && target.elements.some((el) => Math.abs(el.x - x) < 2 && Math.abs(el.y - y) < 2)) [x, y] = [x + 14, y + 14];
    const el = { ...draft, id: newFreeId(), x: round2(x), y: round2(y), w: round2(draft.w), h: round2(draft.h) } as FreeElement;
    dispatch({ type: "change", change: (d) => addElements(d, place.page, [el]), select: [el.id], page: place.page, key: `write:${el.id}` });
    announce(`Agregaste ${elementLabel(el).toLowerCase()}.`);
    // Un texto nuevo queda listo para escribir encima.
    if (el.type === "text") setEditing(el.id);
    else focusElement(el.id);
  }
  const focusElement = (id: string) => requestAnimationFrame(() => pagesRef.current?.querySelector<HTMLElement>(`[data-free-element="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));

  const dropAt = useRef<Place | null>(null);
  const images = useImageUpload(assets.length, (asset) => {
    setAssets((list) => (list.some((x) => x.id === asset.id) ? list : [asset, ...list]));
    const place = dropAt.current ?? undefined;
    dropAt.current = null;
    add(imageDraft(asset), place, !!place);
  });
  const upload = (file: File | undefined, place: Place | null = null) => {
    dropAt.current = place;
    images.upload(file);
  };
  const addImage = (assetId: string, place?: Place) => {
    const asset = assets.find(({ id }) => id === assetId);
    if (asset) add(imageDraft(asset), place, !!place);
  };

  // ─── Lo elegido ──────────────────────────────────────────────────────────────
  const selectedNow = () => {
    const s = latest.current.state;
    return pageOf(s).elements.filter((el) => s.selected.includes(el.id));
  };
  const unlocked = () => selectedNow().filter((el) => !el.locked);

  function update(fn: (el: FreeElement) => FreeElement, key?: string) {
    const ids = new Set(selectedNow().map(({ id }) => id));
    dispatch({ type: "change", key, change: (doc) => mapElements(doc, (el) => (ids.has(el.id) ? fn(el) : el)) });
  }
  function order(to: Reorder) {
    const s = latest.current.state;
    if (s.selected.length) dispatch({ type: "change", change: (doc) => updatePage(doc, s.page, (p) => reorder(p, s.selected, to)) });
  }
  function align(to: AlignTo) {
    const els = unlocked();
    dispatch({ type: "change", change: (doc) => replaceElements(doc, alignElements(els, to)) });
  }
  function group() {
    const els = unlocked();
    if (els.length < 2) return;
    const id = newFreeId();
    const last = els.at(-1)!.id;
    const ids = els.map((el) => el.id);
    // Quedan juntos también en las capas, a la altura del que estaba más adelante.
    dispatch({
      type: "change",
      change: (doc) =>
        updatePage(doc, latest.current.state.page, (p) => {
          const at = p.elements.slice(0, p.elements.findIndex((el) => el.id === last)).filter((el) => !ids.includes(el.id)).length;
          const rest = p.elements.filter((el) => !ids.includes(el.id));
          return { ...p, elements: [...rest.slice(0, at), ...els.map((el) => ({ ...el, group: id })), ...rest.slice(at)] };
        }),
    });
    announce(`Agrupaste ${els.length} elementos.`);
  }
  function ungroup() {
    update(({ group: _group, ...el }) => el as FreeElement);
    announce("Desagrupaste.");
  }
  function insert(els: readonly FreeElement[], by: number) {
    const s = latest.current.state;
    if (!els.length) return;
    if (!roomIn(pageOf(s), els.length)) return notify.error(FULL);
    const copies = cloneElements(els, newFreeId, by);
    dispatch({ type: "change", change: (doc) => addElements(doc, s.page, copies), select: copies.map(({ id }) => id) });
  }
  function remove() {
    const els = unlocked();
    if (!els.length) return;
    const ids = els.map(({ id }) => id);
    dispatch({ type: "change", change: (doc) => removeElements(doc, ids), select: [] });
    announce(`${els.length === 1 ? "Eliminaste un elemento" : `Eliminaste ${els.length} elementos`}. Podés deshacerlo con Comando o Control más Z.`);
    areaRef.current?.focus({ preventScroll: true });
  }
  function nudge(x: number, y: number) {
    const els = unlocked();
    const ids = els.map(({ id }) => id);
    if (ids.length) dispatch({ type: "change", key: `nudge:${ids.join()}`, change: (doc) => mapElements(doc, (el) => (ids.includes(el.id) ? { ...el, x: round2(el.x + x), y: round2(el.y + y) } : el)) });
  }

  // ─── Hojas ───────────────────────────────────────────────────────────────────
  const showPage = (id: string) =>
    requestAnimationFrame(() =>
      pagesRef.current?.querySelector(`[data-free-page="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }),
    );
  function insertPage(next: FreePage, after: number) {
    dispatch({ type: "change", change: (doc) => ({ ...doc, pages: [...doc.pages.slice(0, after + 1), next, ...doc.pages.slice(after + 1)] }), page: next.id, select: [] });
    showPage(next.id);
  }
  /** Las hojas de una receta, para verlas o para ponerlas: ocupa la hoja en la que se está si está vacía; si no, va en una nueva. */
  async function drawRecipe(recipe: SheetRecipe, photo: SheetPhoto | null) {
    const measure = await screenMeasure("notoSans");
    const { state: s } = latest.current;
    const here = pageOf(s);
    const empty = here.elements.length === 0;
    const { background } = here;
    // Sobre una hoja sin tocar va papel: los blancos encimados no se distinguen.
    const plain = empty && background.color === "#FFFFFF" && background.texture === "none" && !background.assetId;
    const paper: FreePage["background"] = plain ? { color: "#EDE5D8", texture: "paper", assetId: null } : background;
    const sheets = recipeSheet(recipe, photo, paper, measure, newFreeId).map((elements): FreePage => ({ id: newFreeId(), background: paper, elements }));
    if (empty) sheets[0]!.id = here.id;
    return { s, here, empty, sheets };
  }
  async function addRecipe({ photo, photoLeftOut, ...recipe }: DesignRecipe): Promise<boolean> {
    if (photo) setAssets((list) => (list.some((x) => x.id === photo.id) ? list : [photo, ...list]));
    const { s, here, empty, sheets } = await drawRecipe(recipe, photo);
    if (s.doc.pages.length + sheets.length - (empty ? 1 : 0) > FREE_LIMITS.maxPages) {
      notify.error(`Un diseño lleva hasta ${FREE_LIMITS.maxPages} hojas. Eliminá alguna para sumar la receta.`);
      return false;
    }
    const at = s.doc.pages.indexOf(here);
    dispatch({
      type: "change",
      change: (doc) => ({ ...doc, pages: [...doc.pages.slice(0, empty ? at : at + 1), ...sheets, ...doc.pages.slice(at + 1)] }),
      page: sheets[0]!.id,
      select: [],
    });
    showPage(sheets[0]!.id);
    announce(`Agregaste la receta ${recipe.name}.`);
    if (photoLeftOut === "quota") notify.info("La receta entró sin foto: ya tenés las 30 imágenes. Eliminá una para sumarla.");
    else if (photoLeftOut) notify.info("La receta entró sin foto: no se pudo copiar.");
    return true;
  }
  function movePage(index: number, by: -1 | 1) {
    dispatch({
      type: "change",
      change: (doc) => {
        const pages = [...doc.pages];
        [pages[index], pages[index + by]] = [pages[index + by]!, pages[index]!];
        return { ...doc, pages };
      },
    });
  }
  const canAddPage = state.doc.pages.length < FREE_LIMITS.maxPages;
  const pageTools = (p: FreePage, i: number) => (
    <div className="flex h-10 items-center justify-between pb-1 pl-1">
      <h2 className="text-callout font-medium">Hoja {i + 1}</h2>
      <div className="flex">
        {i > 0 ? <ToolButton label={`Subir la hoja ${i + 1}`} onClick={() => movePage(i, -1)}><ArrowUp strokeWidth={1.75} aria-hidden /></ToolButton> : null}
        {i < state.doc.pages.length - 1 ? <ToolButton label={`Bajar la hoja ${i + 1}`} onClick={() => movePage(i, 1)}><ArrowDown strokeWidth={1.75} aria-hidden /></ToolButton> : null}
        <ToolButton label={`Duplicar la hoja ${i + 1}`} disabled={!canAddPage} onClick={() => insertPage({ ...p, id: newFreeId(), elements: cloneElements(p.elements, newFreeId).map((el, k) => (p.elements[k]!.locked ? { ...el, locked: true } : el)) }, i)}><Copy strokeWidth={1.75} aria-hidden /></ToolButton>
        {state.doc.pages.length > 1 ? (
          <ToolButton
            label={`Eliminar la hoja ${i + 1}`}
            onClick={() => {
              dispatch({ type: "change", change: (doc) => ({ ...doc, pages: doc.pages.filter(({ id }) => id !== p.id) }), select: [] });
              announce(`Eliminaste la hoja ${i + 1}. Podés deshacerlo con Comando o Control más Z.`);
            }}
          >
            <Trash2 strokeWidth={1.75} aria-hidden />
          </ToolButton>
        ) : null}
      </div>
    </div>
  );
  /** Sin nada elegido, la hoja de trabajo es la que se está mirando. */
  function onScroll() {
    const s = latest.current.state;
    if (s.selected.length || s.doc.pages.length === 1) return;
    const area = areaRef.current!.getBoundingClientRect();
    const middle = (area.top + area.bottom) / 2;
    const at = pageRects().find(({ rect }) => rect.top <= middle && rect.bottom >= middle);
    if (at && at.id !== s.page) dispatch({ type: "select", ids: [], page: at.id });
  }

  // ─── Atajos y portapapeles ───────────────────────────────────────────────────
  const clip = useRef<{ els: FreeElement[]; mark: string; by: number }>({ els: [], mark: "", by: 0 });
  const pasting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function pasteOwn() {
    clip.current.by += 14;
    insert(clip.current.els, clip.current.by);
  }
  const actions = { save: saving.save, order, align, group, ungroup, remove, nudge, insert, selectedNow, update, pasteOwn, upload, add, visiblePlace };
  const latest = useRef({ state, editing, ...actions });
  latest.current = { state, editing, ...actions };

  useEffect(() => {
    /** Con un cuadro abierto o escribiendo, los atajos no tocan la hoja. */
    const onCanvas = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      !target.closest("input:not([type=range]):not([type=color]), textarea, select, [contenteditable]") &&
      !document.querySelector('[role="dialog"]:not([data-editor-popover]), [role="alertdialog"], [data-editor-popover][data-state="open"]') &&
      (target === document.body || !!target.closest("[data-designer-stage]"));

    const onKeyDown = (e: KeyboardEvent) => {
      const now = latest.current;
      const key = e.key.toLowerCase();
      const cmd = e.metaKey || e.ctrlKey;
      if (cmd && key === "s") {
        e.preventDefault();
        void now.save();
        return;
      }
      const typing = e.target instanceof HTMLElement && !!e.target.closest("input:not([type=range]):not([type=color])");
      if (cmd && (key === "z" || key === "y") && !typing && !document.querySelector('[role="dialog"]:not([data-editor-popover]), [role="alertdialog"]')) {
        e.preventDefault();
        dispatch({ type: key === "y" || e.shiftKey ? "redo" : "undo" });
        return;
      }
      if (!onCanvas(e.target)) return;
      const { selected } = now.state;
      const run = (fn: () => void) => {
        e.preventDefault();
        fn();
      };
      if (cmd) {
        const one = now.selectedNow();
        if (key === "a") return run(() => dispatch({ type: "select", ids: pageOf(now.state).elements.filter((el) => !el.locked).map(({ id }) => id) }));
        if (key === "v") {
          // Si el navegador avisa con «paste», manda eso; si no, se pega lo propio.
          pasting.current = setTimeout(() => clip.current.els.length && latest.current.pasteOwn(), 80);
          return;
        }
        if (!selected.length) return;
        if (key === "d") return run(() => now.insert(one, 14));
        if (key === "g") return run(() => (e.shiftKey ? now.ungroup() : now.group()));
        if (key === "]" || key === "}") return run(() => now.order(e.shiftKey ? "front" : "forward"));
        if (key === "[" || key === "{") return run(() => now.order(e.shiftKey ? "back" : "backward"));
        if (key === "b" || key === "u")
          return run(() => {
            const field = key === "b" ? "bold" : "underline";
            const text = one.find((el) => el.type === "text");
            if (text?.type === "text") now.update((el) => (el.type === "text" && !el.locked && (field === "underline" || FREE_FONTS[el.font].bold !== null) ? { ...el, [field]: !text[field] } : el));
          });
        if (key === "c" || key === "x") {
          clip.current = { els: one, mark: "", by: key === "x" ? -14 : 0 };
          // El borrado va después de copiar.
          if (key === "x") requestAnimationFrame(() => latest.current.remove());
        }
        return;
      }
      if (e.altKey) return;
      if (e.key === "Escape") return run(() => dispatch({ type: "select", ids: [] }));
      if (!selected.length) return;
      const step = e.shiftKey ? 10 : 1;
      if (e.key === "Delete" || e.key === "Backspace") return run(now.remove);
      if (e.key === "ArrowLeft") return run(() => now.nudge(-step, 0));
      if (e.key === "ArrowRight") return run(() => now.nudge(step, 0));
      if (e.key === "ArrowUp") return run(() => now.nudge(0, -step));
      if (e.key === "ArrowDown") return run(() => now.nudge(0, step));
      if (e.key === "Enter" && !(e.target as HTMLElement).closest("button")) {
        const [el] = now.selectedNow();
        if (selected.length === 1 && el?.type === "text" && !el.locked) run(() => setEditing(el.id));
      }
    };
    const onCopy = (e: ClipboardEvent) => {
      if (!onCanvas(e.target) || !clip.current.els.length || !latest.current.state.selected.length) return;
      // Marca para reconocer, al pegar, que lo último copiado fue esto y no otra cosa de afuera.
      clip.current.mark = clip.current.els.map(elementLabel).join("\n");
      e.clipboardData?.setData("text/plain", clip.current.mark);
      e.preventDefault();
    };
    const onPaste = (e: ClipboardEvent) => {
      if (!onCanvas(e.target)) return;
      clearTimeout(pasting.current);
      const now = latest.current;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      const text = e.clipboardData?.getData("text/plain") ?? "";
      e.preventDefault();
      if (file) return now.upload(file);
      if (clip.current.els.length && (!clip.current.mark || !text || text === clip.current.mark)) return now.pasteOwn();
      const clean = cleanFreeText(text).trim().slice(0, FREE_LIMITS.textMax);
      if (!clean) return;
      const { draft } = TEXT_PRESETS.find(({ key }) => key === "body")!;
      now.add({ ...draft, text: clean, w: 300 });
      setEditing(null);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCopy);
    document.addEventListener("paste", onPaste);
    return () => {
      clearTimeout(pasting.current);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCopy);
      document.removeEventListener("paste", onPaste);
    };
  }, []);

  // ─── Arrastrar desde el panel ────────────────────────────────────────────────
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }));
  function onDragEnd({ activatorEvent, delta, active }: DragEndEvent) {
    setDragged(null);
    const data = active.data.current as FreeDragData | LibraryDragData | undefined;
    const from = "touches" in activatorEvent ? (activatorEvent as TouchEvent).touches[0] : (activatorEvent as MouseEvent);
    if (!from || !data) return;
    const [x, y] = [from.clientX + delta.x, from.clientY + delta.y];
    const area = areaRef.current!.getBoundingClientRect();
    const place = x >= area.left && y >= area.top ? placeAt(x, y) : null;
    if (!place) return;
    if (data.kind === "draft") add(data.draft, place, true);
    else if (data.kind === "image") addImage(data.assetId, place);
  }

  const grouped = new Set(picked.map((el) => el.group ?? el.id));
  const single = picked.length === 1 ? picked[0]! : null;
  return (
    <div className="ink-accent fixed inset-0 z-40 flex flex-col bg-background text-foreground">
      <DesignerTopbar
        name={state.name}
        nameError={saving.nameError}
        onRename={(name) => dispatch({ type: "rename", name })}
        status={saving.status}
        onBack={() => void saving.back()}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: "undo" })}
        onRedo={() => dispatch({ type: "redo" })}
        onPreview={() => void preview.open({ content: savableDesign(state.doc) }, state.name || "Diseño")}
        onSave={() => void saving.save()}
      />
      <DndContext id="libre" sensors={sensors} autoScroll={false} accessibility={SILENT} onDragStart={({ active }) => setDragged(active.data.current as FreeDragData)} onDragCancel={() => setDragged(null)} onDragEnd={onDragEnd}>
        <div className="grid min-h-0 flex-1 grid-cols-[18rem_minmax(0,1fr)]">
          <aside aria-label="Agregar, fotos, hoja y capas" className="flex min-h-0 flex-col">
            <div className="px-4 pb-1 pt-1">
              <SegmentedControl aria-label="Panel" size="lg" fullWidth value={tab} onValueChange={setTab} options={TABS} className="[&_button]:px-1" />
            </div>
            <m.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={springs.quick} className="designer-panel min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {tab === "add" ? (
                <AddPanel accent={accent} onAdd={(draft) => add(draft)} recipes={{ draw: async (recipe, photo) => (await drawRecipe(recipe, photo)).sheets, add: addRecipe }} />
              ) : tab === "images" ? (
                <ImageLibrary assets={assets} usedIds={usedIds} uploading={images.uploading} onUpload={(file) => upload(file)} onDeleted={(id) => setAssets((list) => list.filter((x) => x.id !== id))} onAdd={(id) => addImage(id)} />
              ) : tab === "page" ? (
                <PagePanel
                  page={page}
                  index={pageIndex}
                  colors={colors}
                  onImages={() => setTab("images")}
                  onChange={(patch, key) => dispatch({ type: "change", key: key && `${key}:${page.id}`, change: (doc) => updatePage(doc, page.id, (p) => ({ ...p, background: { ...p.background, ...patch } })) })}
                />
              ) : (
                <LayersPanel
                  page={page}
                  selected={state.selected}
                  onSelect={(id, more) => dispatch({ type: "select", ids: more ? (state.selected.includes(id) ? state.selected.filter((x) => x !== id) : [...state.selected, id]) : [id] })}
                  onLock={(id, locked) => dispatch({ type: "change", change: (doc) => mapElements(doc, (el) => (el.id === id ? withLock(el, locked) : el)) })}
                  onMove={(id, over) =>
                    dispatch({
                      type: "change",
                      select: [id],
                      change: (doc) =>
                        updatePage(doc, page.id, (p) => {
                          const elements = [...p.elements];
                          const to = elements.findIndex((el) => el.id === over);
                          const [el] = elements.splice(elements.findIndex((x) => x.id === id), 1);
                          elements.splice(to, 0, el!);
                          return { ...p, elements };
                        }),
                    })
                  }
                />
              )}
            </m.div>
          </aside>
          <div
            data-designer-stage
            className="relative isolate min-h-0 min-w-0 overflow-hidden rounded-tl-3xl"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) e.preventDefault();
            }}
            onDrop={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              upload(e.dataTransfer.files[0], placeAt(e.clientX, e.clientY));
            }}
          >
            <BrandSurface as="span" className="!absolute inset-0 -z-10 block" />
            <div
              ref={areaRef}
              role="region"
              aria-label="Lienzo"
              tabIndex={-1}
              className="designer-scroll size-full overflow-auto overscroll-contain px-12 pb-24 pt-16 outline-none"
              onScroll={onScroll}
              onPointerDown={(e) => {
                if (!(e.target as HTMLElement).closest("section, button")) dispatch({ type: "select", ids: [] });
              }}
            >
              <FreeStage state={state} dispatch={dispatch} zoom={zoom} editing={editing} onEdit={setEditing} pagesRef={pagesRef} pageTools={pageTools} />
              {canAddPage ? (
                <div className="flex justify-center pt-2">
                  <Button type="button" variant="secondary" className="rounded-full px-4" onClick={() => insertPage({ ...blankFreePage(newFreeId()), background: page.background }, state.doc.pages.length - 1)}>
                    <Plus aria-hidden />
                    Agregar hoja
                  </Button>
                </div>
              ) : null}
            </div>
            <SelectionBar visible={picked.length > 0}>
              {picked.length ? (
                <FreeToolbar
                  key={picked.map(({ id }) => id).join()}
                  els={picked}
                  colors={colors}
                  assets={assets}
                  actions={{
                    update,
                    order,
                    align,
                    group: grouped.size > 1 ? group : null,
                    ungroup: picked.some((el) => el.group) && withGroups(page, picked.map(({ id }) => id)).length === picked.length ? ungroup : null,
                    lock: (locked) => update((el) => withLock(el, locked)),
                    duplicate: () => insert(picked, 14),
                    remove,
                    asBackground:
                      single?.type === "image"
                        ? () => {
                            dispatch({ type: "change", select: [], change: (doc) => updatePage(doc, page.id, (p) => ({ ...p, background: { ...p.background, assetId: single.assetId }, elements: p.elements.filter(({ id }) => id !== single.id) })) });
                            setTab("page");
                          }
                        : null,
                  }}
                />
              ) : null}
            </SelectionBar>
            <div className="absolute bottom-4 right-4 z-10">
              <ZoomPill zoom={zoom} onZoom={setZoom} onFit={() => fit()} />
            </div>
          </div>
        </div>
        <DragOverlay dropAnimation={null}>{dragged ? <Ghost data={dragged} /> : null}</DragOverlay>
      </DndContext>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {saving.dialog}
      {preview.dialog}
    </div>
  );
}

function withLock(el: FreeElement, locked: boolean): FreeElement {
  const { locked: _locked, ...rest } = el;
  return (locked ? { ...rest, locked: true } : rest) as FreeElement;
}

/** Lo que se lleva en la mano. */
function Ghost({ data }: { data: FreeDragData | (LibraryDragData & { kind: "image" }) }) {
  return (
    <span aria-hidden className="pointer-events-none grid size-full place-items-center">
      {data.kind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel
        <img src={panelAssetSrc(data.assetId)} alt="" className="max-h-36 max-w-36 drop-shadow-lg" />
      ) : data.draft.type === "text" ? (
        <span className="material-float whitespace-nowrap rounded-full !bg-background/95 px-3.5 py-2 text-callout font-medium">{TEXT_PRESETS.find(({ key }) => key === data.key)?.label}</span>
      ) : (
        <DraftPreview draft={data.draft} size={110} />
      )}
    </span>
  );
}
