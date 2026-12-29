"use client";

// HU-032a-2 (SDD 8.3, N6): editor de diseños a pantalla completa sobre el panel. A la izquierda lo que se agrega (bloques,
// imágenes) y el estilo del documento; en el medio la hoja, que se edita directo; arriba de la hoja, la barra del bloque
// elegido. Estado puro en editor-state.ts (useReducer), arrastre con dnd-kit, atajos, guardado manual con detección de
// conflictos y guarda de cambios sin guardar. Desde 1024 px; más chico, solo el aviso y la vista previa (D14, Q2).
import { useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type DragStartEvent,
} from "@dnd-kit/core";
import { AnimatePresence, m, useMotionValue, useReducedMotionConfig } from "motion/react";
import { ChevronLeft, Eye, Monitor } from "lucide-react";
import {
  canPlaceBlock,
  createBlock,
  DOCUMENT_DESIGN_LIMITS,
  type DesignBlock,
  type DesignContent,
  type DesignBlockType,
  type DesignZone,
  type DocumentDesignV1,
} from "@nutri-bot/core/document-design";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { loadDesignMenuAction } from "@/app/(panel)/plantillas/disenos/actions";
import { BrandSurface } from "@/components/brand-surface";
import { Skeleton } from "@/components/primitives/skeleton";
import { SegmentedControl } from "@/components/segmented-control";
import { Button } from "@/components/ui";
import { dropPlace, type DropPlace, type ZoneBox } from "@/lib/document-design/canvas-geometry";
import { SAMPLE_PLAN_INPUT, type SamplePlanInput } from "@/lib/document-design/sample-plan";
import {
  createEditorState,
  editorReducer,
  editorShortcut,
  findBlock,
  gestureKey,
  isDirty,
  moveAnnouncement,
  zoneBlocks,
  zoneLimit,
} from "@/lib/document-design/editor-state";
import { fades, springs } from "@/lib/motion";
import { notify } from "@/lib/notify";
import { useExitSnapshot } from "@/lib/use-exit-snapshot";
import type { BlockDragData } from "./block-chrome";
import { BlockLibrary, blockIcon, type LibraryDragData } from "./block-library";
import { BlockToolbar, blockLabel } from "./block-toolbar";
import { canvasContext, type CanvasAsset, type CanvasBranding } from "./canvas-blocks";
import { DesignCanvas } from "./design-canvas";
import { DesignerTopbar, ZoomPill } from "./designer-topbar";
import { DocumentProperties } from "./document-properties";
import { ImageLibrary, useImageUpload } from "./image-library";
import { InlineField, type InlineTarget } from "./inline-field";
import type { MenuOption } from "./meals-tools";
import { usePdfPreview } from "./preview-dialog";
import { useDesignSave } from "./use-design-save";
import { useSheetZoom } from "./use-sheet-zoom";
import { DEFAULT_PDF_ACCENT } from "@/lib/pdf-theme";

export type DesignerInitial = { id: string; name: string; revision: number; content: DocumentDesignV1 };

const GALLERY = "/plantillas/disenos";
const WIDE_QUERY = "(min-width: 1024px)";

function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** En el servidor (y al hidratar) se asume pantalla chica: el editor se monta solo en el cliente. */
export function useIsWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_QUERY).matches, () => false);
}

const newBlockId = () => crypto.randomUUID();

/** Zonas donde va un bloque agregado con clic, en orden de preferencia. */
function preferredZones(type: DesignBlockType): DesignZone[] {
  if (type === "footerText" || type === "pageNumber") return ["footer", "header"];
  if (type === "logo" || type === "professional") return ["header", "body", "footer"];
  return ["body", "header", "footer"].filter((z) => canPlaceBlock(type, z as DesignZone)) as DesignZone[];
}

/** Lo que se escribe en la hoja, según el bloque. `null` = su texto sale del plan o de Ajustes. */
function inlineTarget(block: DesignBlock): (InlineTarget & { key: "text" | "label" | "title" }) | null {
  const L = DOCUMENT_DESIGN_LIMITS;
  if (block.type === "text") return { key: "text", label: "Texto", value: block.text, multiline: true, required: true, maxLength: L.textMax, placeholder: "Escribí algo" };
  if (block.type === "patientName" || block.type === "issueDate")
    return { key: "label", label: "Etiqueta", value: block.label, multiline: false, required: false, maxLength: L.labelMax, placeholder: "Etiqueta" };
  if (block.type === "planNotes" || block.type === "patientData") return { key: "title", label: "Título", value: block.title, multiline: false, required: true, maxLength: L.labelMax, placeholder: "Título" };
  return null;
}
const canEditInline = (block: DesignBlock) => inlineTarget(block) !== null;

const TABS = [
  { value: "blocks", label: "Bloques" },
  { value: "images", label: "Imágenes" },
  { value: "style", label: "Estilo" },
] as const;
type Tab = (typeof TABS)[number]["value"];

type DesignerProps = { design: DesignerInitial; assets: CanvasAsset[]; branding: CanvasBranding; menus: MenuOption[] };

export function DesignerShell(props: DesignerProps) {
  return useIsWide() ? <DesignerEditor {...props} /> : <SmallScreen design={props.design} />;
}

/** < 1024 px no se edita (D14): se avisa y se puede ver. En pantallas grandes, mientras hidrata, un esqueleto. */
export function SmallScreen({ design }: { design: { id: string; name: string; content: DesignContent } }) {
  const preview = usePdfPreview();
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-background">
      <div className="grid min-h-full place-items-center p-6 lg:hidden">
        <div className="max-w-sm text-center">
          <Monitor className="mx-auto mb-3 size-8 text-tertiary" strokeWidth={1.75} aria-hidden />
          <h1 className="text-title-3">{design.name}</h1>
          <p className="mt-2 text-body text-muted-foreground">{DESIGN_TEXT.smallScreen}.</p>
          <div className="mt-5 flex flex-col gap-2">
            <Button onClick={() => void preview.open({ content: design.content }, design.name)}>
              <Eye aria-hidden />
              Vista previa
            </Button>
            <Link href={`${GALLERY}?diseno=${design.id}`} className="inline-flex min-h-11 items-center justify-center gap-0.5 text-callout text-primary">
              <ChevronLeft className="size-4" aria-hidden />
              Volver a los diseños
            </Link>
          </div>
        </div>
      </div>
      <div className="hidden h-full flex-col lg:flex" role="status" aria-busy="true">
        <span className="sr-only">Cargando…</span>
        <DesignerSkeleton />
      </div>
      {preview.dialog}
    </div>
  );
}

/** 3e: esqueleto del editor (también lo usa loading.tsx). */
export function DesignerSkeleton() {
  return (
    <>
      <div className="flex h-16 items-center gap-3 px-4">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="ml-auto h-9 w-72 rounded-xl" />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[18rem_minmax(0,1fr)]">
        <div className="space-y-3 px-5 py-2">
          <Skeleton className="mb-6 h-10 w-full rounded-full" />
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
        <div className="overflow-hidden rounded-tl-3xl bg-grouped px-8 pt-20">
          <Skeleton className="mx-auto aspect-[595/842] w-full max-w-[685px] bg-white" />
        </div>
      </div>
    </>
  );
}

type ActiveDrag = { id: string | null; type: DesignBlockType; assetId?: string };

function DesignerEditor({ design, assets: initialAssets, branding, menus }: DesignerProps) {
  const preview = usePdfPreview();
  const [state, dispatch] = useReducer(editorReducer, design, (d) => createEditorState(d.content, d.name, d.revision));
  const [assets, setAssets] = useState(initialAssets);
  const [announcement, setAnnouncement] = useState("");
  const [tab, setTab] = useState<Tab>("blocks");
  /** Bloque en el que se está escribiendo, y dónde arranca el cursor. */
  const [editing, setEditing] = useState<{ id: string; caret: number | "all" } | null>(null);
  /** Bloque de comidas con su panel «Diseño» abierto. */
  const [looksFor, setLooksFor] = useState<string | null>(null);
  const sheetMenu = useSheetMenu(menus);
  const [issuedAt] = useState(() => new Date());
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const { zoom, setZoom, fit } = useSheetZoom(canvasAreaRef, sheetRef);

  const saving = useDesignSave({
    design,
    doc: state.doc,
    name: state.name,
    revision: state.savedRevision,
    dirty: isDirty(state),
    onSaved: (revision, saved) => dispatch({ type: "markSaved", revision, saved }),
    onReload: ({ content, name, revision }) => dispatch({ type: "reset", doc: content, name, revision }),
  });

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const usedAssetIds = useMemo(
    () => new Set([...state.doc.header.blocks, ...state.doc.body.blocks, ...state.doc.footer.blocks].flatMap((b) => (b.type === "image" ? [b.assetId] : []))),
    [state.doc],
  );
  const usedTypes = useMemo(() => new Set([...state.doc.header.blocks, ...state.doc.body.blocks, ...state.doc.footer.blocks].map((b) => b.type)), [state.doc]);
  const selectedBlock = state.selected ? findBlock(state.doc, state.selected.id)?.block ?? null : null;
  const editingTarget = editing && selectedBlock?.id === editing.id ? inlineTarget(selectedBlock) : null;
  const ctx = {
    ...useMemo(
      () => canvasContext({ design: state.doc, input: sheetMenu.input, issuedAt, branding, assets: assetMap, scale: zoom }),
      [state.doc, sheetMenu.input, issuedAt, branding, assetMap, zoom],
    ),
    editing:
      editing && editingTarget
        ? {
            id: editing.id,
            field: (
              <InlineField
                key={editing.id}
                target={editingTarget}
                caret={editing.caret}
                onChange={(text) =>
                  dispatch({ type: "updateBlock", id: editing.id, patch: { [editingTarget.key]: text }, coalesceKey: `${editing.id}:${editingTarget.key}`, now: Date.now() })
                }
                onDone={({ empty, refocus }) => {
                  setEditing((current) => (current?.id === editing.id ? null : current));
                  // Un texto vacío no es nada: se va, como en cualquier editor.
                  if (empty && editingTarget.key === "text") remove(editing.id);
                  else if (refocus) focusBlock(editing.id);
                }}
              />
            ),
          }
        : undefined,
  };

  // ─── Acciones ────────────────────────────────────────────────────────────────
  const announce = (text: string) => setAnnouncement(text);

  const blockElement = (id: string) => sheetRef.current?.querySelector<HTMLElement>(`[data-block-id="${CSS.escape(id)}"]`) ?? null;
  const focusBlock = (id: string) => requestAnimationFrame(() => blockElement(id)?.querySelector<HTMLElement>("[role=button]")?.focus({ preventScroll: true }));
  const reveal = (id: string) =>
    requestAnimationFrame(() =>
      blockElement(id)?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }),
    );

  /** Agrega un bloque: en `place` o, si no hay, debajo del elegido; si ahí no va, al final de la zona que le toca. */
  function add(type: DesignBlockType, opts: { assetId?: string; place?: { zone: DesignZone; index: number } } = {}) {
    const { doc, selected } = latest.current.state;
    const fits = (z: DesignZone) => canPlaceBlock(type, z) && zoneBlocks(doc, z).length < zoneLimit(z);
    const near = selected ? findBlock(doc, selected.id) : null;
    const zone = opts.place?.zone ?? (near && fits(near.zone) ? near.zone : preferredZones(type).find(fits));
    if (!zone || !fits(zone)) {
      notify.error("No hay lugar para ese bloque: la zona llegó al máximo.");
      return;
    }
    const index = opts.place?.index ?? (near?.zone === zone ? near.index + 1 : undefined);
    const block = createBlock(type, newBlockId(), opts.assetId ? { assetId: opts.assetId } : undefined);
    dispatch({ type: "addBlock", zone, block, index });
    announce(`Agregaste ${blockLabel(type)}.`);
    // Un texto nuevo ya queda listo para escribir encima.
    if (type === "text") setEditing({ id: block.id, caret: "all" });
    // Las comidas, para elegir cómo se ven.
    else if (type === "meals") setLooksFor(block.id);
    else focusBlock(block.id);
    reveal(block.id);
  }
  /** Lleva al bloque de ese tipo que ya está en la hoja. */
  function show(type: DesignBlockType) {
    const { doc } = latest.current.state;
    for (const zone of ["header", "body", "footer"] as const) {
      const block = zoneBlocks(doc, zone).find((b) => b.type === type);
      if (!block) continue;
      dispatch({ type: "select", target: { zone, id: block.id } });
      if (type === "meals") setLooksFor(block.id);
      else focusBlock(block.id);
      reveal(block.id);
      return;
    }
  }
  const images = useImageUpload(assets.length, (asset) => {
    setAssets((list) => (list.some((x) => x.id === asset.id) ? list : [asset, ...list]));
    add("image", { assetId: asset.id });
  });

  function moveBy(id: string, delta: -1 | 1) {
    const found = findBlock(state.doc, id);
    if (!found) return;
    const total = zoneBlocks(state.doc, found.zone).length;
    const to = found.index + delta;
    if (to < 0 || to >= total) return;
    dispatch({ type: "moveBlockBy", id, delta });
    announce(moveAnnouncement(blockLabel(found.block.type), to + 1, total));
    reveal(id);
  }

  function remove(id: string) {
    const found = findBlock(state.doc, id);
    if (!found) return;
    dispatch({ type: "removeBlock", id });
    announce(`Eliminaste ${blockLabel(found.block.type)}. Podés deshacerlo con Comando o Control más Z.`);
    canvasAreaRef.current?.focus({ preventScroll: true });
  }

  function duplicate(id: string) {
    const newId = newBlockId();
    dispatch({ type: "duplicateBlock", id, newId });
    focusBlock(newId);
    reveal(newId);
  }

  const actionsFor = (zone: DesignZone, id: string) => {
    const list = zoneBlocks(state.doc, zone);
    const index = list.findIndex((b) => b.id === id);
    return {
      onMoveUp: index > 0 ? () => moveBy(id, -1) : null,
      onMoveDown: index < list.length - 1 ? () => moveBy(id, 1) : null,
      onDuplicate: list.length < zoneLimit(zone) ? () => duplicate(id) : null,
      onRemove: () => remove(id),
    };
  };

  const save = saving.save;

  // ─── Atajos ─────────────────────────────────────────────────────────────────
  const latest = useRef({ state, save, remove, moveBy, duplicate });
  latest.current = { state, save, remove, moveBy, duplicate };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void latest.current.save();
        return;
      }
      // Con un diálogo abierto, los atajos no tocan la hoja; con un panel de la barra (color, espacio), solo deshacer.
      if (document.querySelector('[role="dialog"]:not([data-editor-popover]), [role="alertdialog"]')) return;
      // Uno que se está yendo (su animación todavía corre) ya no cuenta.
      const panel = !!document.querySelector('[data-editor-popover][data-state="open"]');
      const selected = latest.current.state.selected;
      const onCanvas = !panel && !!target && (target === document.body || !!target.closest("[data-designer-stage]"));
      const shortcut = editorShortcut(
        {
          key: e.key,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          targetTag: target instanceof HTMLInputElement && (target.type === "range" || target.type === "color") ? "" : (target?.tagName ?? ""),
          targetEditable: !!target?.isContentEditable,
        },
        !!selected && onCanvas,
      );
      if (!shortcut) return;
      e.preventDefault();
      if (shortcut === "undo") dispatch({ type: "undo" });
      else if (shortcut === "redo") dispatch({ type: "redo" });
      else if (!selected) return;
      else if (shortcut === "deselect") dispatch({ type: "select", target: null });
      else if (shortcut === "delete") latest.current.remove(selected.id);
      else if (shortcut === "duplicate") latest.current.duplicate(selected.id);
      else latest.current.moveBy(selected.id, shortcut === "moveUp" ? -1 : 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ─── Arrastre ───────────────────────────────────────────────────────────────
  const drag = useCanvasDrag({ doc: state.doc, sheetRef, areaRef: canvasAreaRef });
  function onDragEnd() {
    const { active, place } = drag.finish();
    if (!active || !place) return;
    if (!active.id) return add(active.type, { assetId: active.assetId, place });
    dispatch({ type: "placeBlock", id: active.id, zone: place.zone, index: place.index });
    focusBlock(active.id);
    announce(`Moviste ${blockLabel(active.type)}.`);
  }

  // ─── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="ink-accent fixed inset-0 z-40 flex flex-col bg-background text-foreground">
      <DesignerTopbar
        name={state.name}
        nameError={saving.nameError}
        onRename={(name) => dispatch({ type: "rename", name, now: Date.now() })}
        status={saving.status}
        onBack={() => void saving.back()}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: "undo" })}
        onRedo={() => dispatch({ type: "redo" })}
        onPreview={() => void preview.open({ content: state.doc, menuId: sheetMenu.menu.current ?? undefined }, state.name || "Diseño")}
        onSave={() => void save()}
      />
      <DndContext
        sensors={drag.sensors}
        collisionDetection={pointerWithin}
        // Solo se desplaza la hoja: el panel del que salió el bloque se queda quieto.
        autoScroll={{ canScroll: (el) => el === canvasAreaRef.current }}
        accessibility={SILENT}
        onDragStart={drag.start}
        onDragCancel={drag.cancel}
        onDragEnd={onDragEnd}
      >
        <div className="grid min-h-0 flex-1 grid-cols-[18rem_minmax(0,1fr)]">
          <aside aria-label="Bloques, imágenes y estilo" className="flex min-h-0 flex-col">
            <div className="px-4 pb-1 pt-1">
              <SegmentedControl aria-label="Panel" size="lg" fullWidth value={tab} onValueChange={setTab} options={TABS} className="[&_button]:px-1" />
            </div>
            <m.div
              key={tab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={springs.quick}
              className="designer-panel min-h-0 flex-1 overflow-y-auto overscroll-contain"
            >
              {tab === "blocks" ? (
                <BlockLibrary used={usedTypes} onAdd={add} onShow={show} />
              ) : tab === "images" ? (
                <ImageLibrary
                  assets={assets}
                  usedIds={usedAssetIds}
                  uploading={images.uploading}
                  onUpload={images.upload}
                  onDeleted={(id) => setAssets((list) => list.filter((x) => x.id !== id))}
                  onAdd={(assetId) => add("image", { assetId })}
                />
              ) : (
                <DocumentProperties
                  doc={state.doc}
                  accent={ctx.accent}
                  settingsAccent={branding.accentColor || DEFAULT_PDF_ACCENT}
                  onChange={(patch, coalesceKey) => dispatch({ type: "updateDocument", patch, coalesceKey, now: Date.now() })}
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
              images.upload(e.dataTransfer.files[0]);
            }}
          >
            <BrandSurface as="span" className="!absolute inset-0 -z-10 block" />
            <div
              ref={canvasAreaRef}
              role="region"
              aria-label="Hoja del diseño"
              tabIndex={-1}
              className="designer-scroll size-full overflow-auto overscroll-contain px-12 pb-24 pt-20 outline-none"
              onPointerDown={(e) => {
                if (!(e.target as HTMLElement).closest("[data-sheet]")) dispatch({ type: "select", target: null });
              }}
            >
              <DropArea>
                <DesignCanvas
                  ctx={ctx}
                  sheetRef={sheetRef}
                  selectedId={state.selected?.id ?? null}
                  dragging={drag.active !== null}
                  drop={drag.place?.line ?? null}
                  canEdit={canEditInline}
                  onSelect={(zone, id) => {
                    if (state.selected?.id !== id) dispatch({ type: "select", target: { zone, id } });
                  }}
                  onEdit={(id, caret) => {
                    const block = findBlock(state.doc, id)?.block;
                    const text = block ? inlineTarget(block)?.value : undefined;
                    if (text !== undefined) setEditing({ id, caret: Math.min(caret ?? text.length, text.length) });
                  }}
                  onResize={(block, value, gesture) =>
                    dispatch({ type: "updateBlock", id: block.id, patch: block.type === "image" ? { widthPct: value } : { heightPt: value }, coalesceKey: gestureKey(gesture), now: Date.now() })
                  }
                  onClearSelection={() => dispatch({ type: "select", target: null })}
                  onHeader={() => setTab("style")}
                />
              </DropArea>
            </div>
            <SelectionBar visible={selectedBlock !== null && drag.active === null}>
              {selectedBlock && state.selected ? (
                <BlockToolbar
                  key={selectedBlock.id}
                  block={selectedBlock}
                  ctx={ctx}
                  menu={sheetMenu.menu}
                  looks={{ open: looksFor === selectedBlock.id, onOpenChange: (open) => setLooksFor(open ? selectedBlock.id : null) }}
                  settingsAccent={branding.accentColor || DEFAULT_PDF_ACCENT}
                  onAccent={(accent, custom) => dispatch({ type: "updateDocument", patch: { theme: { accent } }, coalesceKey: custom ? "accent" : undefined, now: Date.now() })}
                  row={state.selected.zone !== "body"}
                  onChange={(patch, coalesceKey) => dispatch({ type: "updateBlock", id: selectedBlock.id, patch, coalesceKey, now: Date.now() })}
                  onEditText={canEditInline(selectedBlock) && !editingTarget ? () => setEditing({ id: selectedBlock.id, caret: inlineTarget(selectedBlock)?.value.length ?? 0 }) : null}
                  actions={actionsFor(state.selected.zone, selectedBlock.id)}
                />
              ) : null}
            </SelectionBar>
            <div className="absolute bottom-4 right-4 z-10">
              <ZoomPill zoom={zoom} onZoom={setZoom} onFit={() => fit()} />
            </div>
          </div>
        </div>
        <DragChip active={drag.active} x={drag.x} y={drag.y} />
      </DndContext>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      {saving.dialog}
      {preview.dialog}
    </div>
  );
}

/** Con qué se llena la hoja: el plan de ejemplo o un menú propio, que se pide al elegirlo. No forma parte del diseño. */
function useSheetMenu(options: MenuOption[]) {
  const [shown, setShown] = useState<{ id: string | null; input: SamplePlanInput }>({ id: null, input: SAMPLE_PLAN_INPUT });
  const [loading, setLoading] = useState(false);
  const run = useRef(0);
  async function pick(id: string | null) {
    const mine = ++run.current;
    if (id === null) {
      setLoading(false);
      setShown({ id: null, input: SAMPLE_PLAN_INPUT });
      return;
    }
    setLoading(true);
    const res = await loadDesignMenuAction(id).catch(() => null);
    if (mine !== run.current) return; // eligió otro mientras tanto
    setLoading(false);
    if (res?.ok) setShown({ id, input: res.input });
    else notify.error(res?.error ?? "No pudimos traer ese menú. Probá de nuevo.");
  }
  return { input: shown.input, menu: { options, current: shown.id, loading, onPick: (id: string | null) => void pick(id) } };
}

/** dnd-kit anuncia en inglés; mover con el teclado es Alt + flechas o la barra, con anuncios propios. */
const SILENT = {
  announcements: { onDragStart: () => undefined, onDragOver: () => undefined, onDragEnd: () => undefined, onDragCancel: () => undefined },
  screenReaderInstructions: { draggable: "" },
};

/** Le dice a dnd-kit que la hoja es el destino: al acercarse a un borde, se desplaza sola. */
function DropArea({ children }: { children: React.ReactNode }) {
  const { setNodeRef } = useDroppable({ id: "sheet" });
  return (
    <div ref={setNodeRef} className="w-max min-w-full">
      {children}
    </div>
  );
}

/** Barra del bloque: baja al elegir uno y se va al soltarlo. Entre un bloque y otro se queda. */
export function SelectionBar({ visible, children }: { visible: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotionConfig();
  const content = useExitSnapshot(children, visible);
  const hidden = reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97 };
  return (
    <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
      <AnimatePresence>
        {visible ? (
          <m.div
            key="bar"
            className="material-float pointer-events-auto max-w-full overflow-x-auto rounded-2xl !bg-background/90 [scrollbar-width:none]"
            initial={hidden}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={hidden}
            transition={reduced ? fades.fast : springs.quick}
          >
            {content}
          </m.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Lo que se lleva en la mano: el nombre del bloque, pegado al puntero. */
function DragChip({ active, x, y }: { active: ActiveDrag | null; x: ReturnType<typeof useMotionValue<number>>; y: ReturnType<typeof useMotionValue<number>> }) {
  const Icon = active ? blockIcon(active.type) : null;
  return (
    <AnimatePresence>
      {active && Icon ? (
        <m.div key="chip" aria-hidden className="pointer-events-none fixed left-0 top-0 z-50" style={{ x, y }} exit={{ opacity: 0, transition: fades.fast }}>
          <m.span
            initial={{ scale: 0.9 }}
            animate={{ scale: 1 }}
            transition={springs.quick}
            className="material-float !bg-background/95 ml-3 mt-3 inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-callout font-medium"
          >
            <Icon className="size-4" strokeWidth={1.75} />
            {blockLabel(active.type)}
          </m.span>
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}

const boxOf = (el: Element) => {
  const { left, top, right, bottom } = el.getBoundingClientRect();
  return { left, top, right, bottom };
};

/** Arrastre sobre la hoja: sigue al puntero y calcula el hueco donde caería (canvas-geometry.ts). */
function useCanvasDrag({ doc, sheetRef, areaRef }: { doc: DocumentDesignV1; sheetRef: React.RefObject<HTMLDivElement | null>; areaRef: React.RefObject<HTMLDivElement | null> }) {
  const [active, setActive] = useState<ActiveDrag | null>(null);
  const [place, setPlace] = useState<DropPlace | null>(null);
  const placeRef = useRef<DropPlace | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Con el dedo hay que dejarlo apretado: si no, desplaza la hoja.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  useEffect(() => {
    if (!active) return;
    const show = (next: DropPlace | null) => {
      placeRef.current = next;
      setPlace(next);
    };
    const measure = () => {
      const [sheet, area] = [sheetRef.current, areaRef.current?.getBoundingClientRect()];
      const point = { x: x.get(), y: y.get() };
      if (!sheet || !area || point.x < area.left || point.x > area.right || point.y < area.top || point.y > area.bottom) return show(null);
      const from = active.id ? findBlock(doc, active.id) : null;
      const zones: ZoneBox[] = [...sheet.querySelectorAll("[data-zone]")]
        .map((el) => ({ el, zone: el.getAttribute("data-zone") as DesignZone }))
        .filter(({ zone }) => canPlaceBlock(active.type, zone) && (from?.zone === zone || zoneBlocks(doc, zone).length < zoneLimit(zone)))
        .map(({ el, zone }) => ({ zone, row: zone !== "body", box: boxOf(el), blocks: [...el.querySelectorAll("[data-block-id]")].map(boxOf) }));
      const next = dropPlace(point, zones);
      // Donde ya está no se marca nada: soltarlo ahí lo deja igual.
      if (!next || (from?.zone === next.zone && (next.index === from.index || next.index === from.index + 1))) return show(null);
      const origin = sheet.getBoundingClientRect();
      show({ ...next, line: { ...next.line, x: next.line.x - origin.left, y: next.line.y - origin.top } });
    };
    const onMove = (e: PointerEvent | TouchEvent) => {
      const point = "touches" in e ? e.touches[0] : e;
      if (!point) return;
      x.set(point.clientX);
      y.set(point.clientY);
      measure();
    };
    measure();
    const area = areaRef.current;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("touchmove", onMove);
    area?.addEventListener("scroll", measure);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("touchmove", onMove);
      area?.removeEventListener("scroll", measure);
    };
  }, [active, doc, sheetRef, areaRef, x, y]);

  function start(e: DragStartEvent) {
    const data = e.active.data.current as LibraryDragData | BlockDragData | undefined;
    const event = e.activatorEvent;
    const point = "touches" in event ? (event as TouchEvent).touches[0] : (event as MouseEvent);
    x.set(point?.clientX ?? 0);
    y.set(point?.clientY ?? 0);
    if (data?.kind === "library") setActive({ id: null, type: data.type });
    else if (data?.kind === "image") setActive({ id: null, type: "image", assetId: data.assetId });
    else if (data) {
      const found = findBlock(doc, data.id);
      if (found) setActive({ id: data.id, type: found.block.type });
    }
  }
  function finish() {
    const result = { active, place: placeRef.current };
    placeRef.current = null;
    setPlace(null);
    setActive(null);
    return result;
  }
  return { sensors, active, place, x, y, start, finish, cancel: () => void finish() };
}
