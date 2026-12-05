"use client";

// HU-032a-2 (SDD 8.3, N6): editor de diseños a pantalla completa sobre el panel. Estado puro en
// editor-state.ts (useReducer), arrastre con dnd-kit (puntero y teclado, anuncios en castellano),
// atajos, guardado manual con detección de conflictos y guarda de cambios sin guardar. Desde 1024 px;
// más chico, solo el aviso y la vista previa (D14, Q2).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { ChevronLeft, Eye, Monitor } from "lucide-react";
import {
  canPlaceBlock,
  createBlock,
  validateDesignName,
  type DesignBlock,
  type DesignBlockType,
  type DesignZone,
  type DocumentDesignV1,
} from "@nutri-bot/core/document-design";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { saveDocumentDesignAction, saveDocumentDesignAsCopyAction } from "@/app/(panel)/plantillas/disenos/actions";
import { useConfirm } from "@/components/confirm";
import { Skeleton } from "@/components/primitives/skeleton";
import { Button } from "@/components/ui";
import { SAMPLE_PLAN_INPUT } from "@/lib/document-design/sample-plan";
import {
  createEditorState,
  editorReducer,
  editorShortcut,
  findBlock,
  isDirty,
  moveAnnouncement,
  zoneBlocks,
  zoneLimit,
} from "@/lib/document-design/editor-state";
import { notify } from "@/lib/notify";
import { BlockLibrary, BLOCK_ICONS, type LibraryDragData } from "./block-library";
import { BlockProperties, blockLabel } from "./block-properties";
import { A4_PT, canvasContext, type CanvasAsset, type CanvasBranding } from "./canvas-blocks";
import { ConflictDialog } from "./conflict-dialog";
import { DesignCanvas } from "./design-canvas";
import { DesignerTopbar, ZOOM_MAX, ZOOM_MIN } from "./designer-topbar";
import { DocumentProperties } from "./document-properties";
import { ImageLibrary } from "./image-library";
import { usePdfPreview } from "./preview-dialog";
import { useUnsavedGuard } from "./unsaved-guard";
import { DEFAULT_PDF_ACCENT } from "@/lib/pdf-theme";
import { DESIGN_BLOCK_CATALOG } from "@nutri-bot/core/document-design";

export type DesignerInitial = { id: string; name: string; revision: number; content: DocumentDesignV1 };

const GALLERY = "/plantillas/disenos";
const WIDE_QUERY = "(min-width: 1024px)";

function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
/** En el servidor (y al hidratar) se asume pantalla chica: el editor se monta solo en el cliente. */
function useIsWide(): boolean {
  return useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE_QUERY).matches, () => false);
}

const newBlockId = () => crypto.randomUUID();

/** Zonas donde va un bloque agregado con clic, en orden de preferencia. */
function preferredZones(type: DesignBlockType): DesignZone[] {
  if (type === "footerText" || type === "pageNumber") return ["footer", "header"];
  if (type === "logo" || type === "professional") return ["header", "body", "footer"];
  return ["body", "header", "footer"].filter((z) => canPlaceBlock(type, z as DesignZone)) as DesignZone[];
}

const labelOf = (type: DesignBlockType) => DESIGN_BLOCK_CATALOG.find((e) => e.type === type)?.label ?? type;

export function DesignerShell(props: { design: DesignerInitial; assets: CanvasAsset[]; branding: CanvasBranding }) {
  const wide = useIsWide();
  const preview = usePdfPreview();
  if (wide) return <DesignerEditor {...props} />;
  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-background">
      {/* 6c: < 1024 px no se edita (D14). En pantallas grandes, mientras hidrata, un esqueleto. */}
      <div className="grid min-h-full place-items-center p-6 lg:hidden">
        <div className="max-w-sm text-center">
          <Monitor className="mx-auto mb-3 size-8 text-tertiary" strokeWidth={1.75} aria-hidden />
          <h1 className="text-title-3">{props.design.name}</h1>
          <p className="mt-2 text-body text-muted-foreground">{DESIGN_TEXT.smallScreen}.</p>
          <div className="mt-5 flex flex-col gap-2">
            <Button onClick={() => void preview.open({ content: props.design.content }, props.design.name)}>
              <Eye aria-hidden />
              Vista previa
            </Button>
            <Link href={GALLERY} className="inline-flex min-h-11 items-center justify-center gap-0.5 text-callout text-primary">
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

/** 3e: esqueleto de 3 paneles (también lo usa loading.tsx). */
export function DesignerSkeleton() {
  return (
    <>
      <div className="flex h-14 items-center gap-3 border-b border-border px-4">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-56" />
        <Skeleton className="ml-auto h-8 w-72" />
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)_18rem]">
        <div className="space-y-3 border-r border-border p-4">
          {Array.from({ length: 9 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </div>
        <div className="bg-grouped p-8">
          <Skeleton className="mx-auto aspect-[595/842] w-full max-w-[595px] bg-white" />
        </div>
        <div className="space-y-3 border-l border-border p-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      </div>
    </>
  );
}

type ActiveDrag =
  | { kind: "block"; id: string; zone: DesignZone; label: string }
  | { kind: "library"; type: DesignBlockType; label: string }
  | { kind: "image"; assetId: string; label: string };

function DesignerEditor({ design, assets: initialAssets, branding }: { design: DesignerInitial; assets: CanvasAsset[]; branding: CanvasBranding }) {
  const router = useRouter();
  const confirm = useConfirm();
  const preview = usePdfPreview();
  const [state, dispatch] = useReducer(editorReducer, design, (d) => createEditorState(d.content, d.name, d.revision));
  const [assets, setAssets] = useState(initialAssets);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [announcement, setAnnouncement] = useState("");
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const [issuedAt] = useState(() => new Date());
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const awaitingReload = useRef(false);

  const dirty = isDirty(state);
  const status = saving ? "saving" : dirty ? "dirty" : "saved";
  const nameError = validateDesignName(state.name).ok ? null : DESIGN_TEXT.nameInvalid;

  const confirmLeave = useCallback(
    () =>
      confirm({
        title: DESIGN_TEXT.unsavedTitle,
        description: "Si salís ahora, se pierden los cambios que no guardaste.",
        confirmLabel: DESIGN_TEXT.leave,
        cancelLabel: DESIGN_TEXT.stay,
      }),
    [confirm],
  );
  const guard = useUnsavedGuard(dirty, confirmLeave);

  // "Recargar" (conflicto): cuando llegan los datos nuevos del servidor, se reemplaza todo.
  useEffect(() => {
    if (!awaitingReload.current) return;
    awaitingReload.current = false;
    dispatch({ type: "reset", doc: design.content, name: design.name, revision: design.revision });
  }, [design]);

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const usedAssetIds = useMemo(
    () => new Set([...state.doc.header.blocks, ...state.doc.body.blocks, ...state.doc.footer.blocks].flatMap((b) => (b.type === "image" ? [b.assetId] : []))),
    [state.doc],
  );
  const ctx = useMemo(
    () => canvasContext({ design: state.doc, input: SAMPLE_PLAN_INPUT, issuedAt, branding, assets: assetMap, scale: zoom }),
    [state.doc, issuedAt, branding, assetMap, zoom],
  );

  // ─── Zoom: "Ajustar" = el ancho disponible (N12), también al abrir. ────────────
  const fit = useCallback(() => {
    const el = canvasAreaRef.current;
    if (!el) return;
    const z = (el.clientWidth - 64) / A4_PT.width;
    setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.floor(z * 20) / 20)));
  }, []);
  useEffect(() => fit(), [fit]);

  // ─── Acciones ────────────────────────────────────────────────────────────────
  const announce = (text: string) => setAnnouncement(text);

  function addToZone(block: DesignBlock, zones: DesignZone[], index?: number): boolean {
    const zone = zones.find((z) => canPlaceBlock(block.type, z) && zoneBlocks(state.doc, z).length < zoneLimit(z));
    if (!zone) {
      notify.error("No hay lugar para ese bloque: la zona llegó al máximo.");
      return false;
    }
    dispatch({ type: "addBlock", zone, block, index });
    announce(`Agregaste ${blockLabel(block.type)}.`);
    requestAnimationFrame(() => document.querySelector(`[data-block-id="${block.id}"]`)?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    return true;
  }
  const addType = (type: DesignBlockType) => addToZone(createBlock(type, newBlockId()), preferredZones(type));
  const addImage = (assetId: string) => addToZone(createBlock("image", newBlockId(), { assetId }), ["body"]);

  function moveBy(id: string, delta: -1 | 1) {
    const found = findBlock(state.doc, id);
    if (!found) return;
    const total = zoneBlocks(state.doc, found.zone).length;
    const to = found.index + delta;
    if (to < 0 || to >= total) return;
    dispatch({ type: "moveBlockBy", id, delta });
    announce(moveAnnouncement(blockLabel(found.block.type), to + 1, total));
  }

  function remove(id: string) {
    const found = findBlock(state.doc, id);
    if (!found) return;
    dispatch({ type: "removeBlock", id });
    announce(`Eliminaste ${blockLabel(found.block.type)}. Podés deshacerlo con Comando o Control más Z.`);
    canvasAreaRef.current?.focus({ preventScroll: true });
  }

  const actionsFor = (zone: DesignZone, id: string) => {
    const list = zoneBlocks(state.doc, zone);
    const index = list.findIndex((b) => b.id === id);
    return {
      onMoveUp: index > 0 ? () => moveBy(id, -1) : null,
      onMoveDown: index < list.length - 1 ? () => moveBy(id, 1) : null,
      onDuplicate: list.length < zoneLimit(zone) ? () => dispatch({ type: "duplicateBlock", id, newId: newBlockId() }) : null,
      onRemove: () => remove(id),
    };
  };

  async function save() {
    if (saving) return;
    const name = validateDesignName(state.name);
    if (!name.ok) {
      notify.error(DESIGN_TEXT.nameInvalid);
      return;
    }
    const sent = { doc: state.doc, name: state.name };
    setSaving(true);
    try {
      const res = await saveDocumentDesignAction({ id: design.id, expectedRevision: state.savedRevision, name: name.name, content: sent.doc });
      if (res.ok) {
        dispatch({ type: "markSaved", revision: res.revision, saved: sent });
        notify.saved(DESIGN_TEXT.saved);
      } else if (res.code === "conflict") setConflict(true);
      else if (res.code === "invalid") notify.error(res.error);
      else notify.error(DESIGN_TEXT.saveFailed);
    } catch {
      // Red caída u otro error: lo editado queda como está.
      notify.error(DESIGN_TEXT.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  async function saveAsCopy() {
    setConflict(false);
    setSaving(true);
    try {
      const res = await saveDocumentDesignAsCopyAction({ sourceId: design.id, name: state.name, content: state.doc });
      if (!res.ok) {
        notify.error(res.error);
        return;
      }
      guard.release();
      notify.saved("Guardaste tus cambios en una copia");
      router.push(`${GALLERY}/${res.id}`);
    } catch {
      notify.error(DESIGN_TEXT.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  function reload() {
    setConflict(false);
    awaitingReload.current = true;
    router.refresh();
  }

  async function back() {
    if (dirty && !(await confirmLeave())) return;
    guard.release();
    router.push(GALLERY);
  }

  // ─── Atajos ─────────────────────────────────────────────────────────────────
  const latest = useRef({ state, save, remove });
  latest.current = { state, save, remove };
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void latest.current.save();
        return;
      }
      // Con un diálogo abierto, los atajos no tocan el lienzo.
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const selected = latest.current.state.selected;
      const onCanvas = !!target && !!canvasAreaRef.current?.contains(target);
      const shortcut = editorShortcut(
        {
          key: e.key,
          metaKey: e.metaKey,
          ctrlKey: e.ctrlKey,
          shiftKey: e.shiftKey,
          targetTag: target?.tagName ?? "",
          targetEditable: !!target?.isContentEditable,
        },
        !!selected && onCanvas,
      );
      if (!shortcut) return;
      e.preventDefault();
      if (shortcut === "undo") dispatch({ type: "undo" });
      else if (shortcut === "redo") dispatch({ type: "redo" });
      else if (selected) latest.current.remove(selected.id);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ─── Arrastre ───────────────────────────────────────────────────────────────
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const collision: CollisionDetection = useCallback((args) => {
    if (!args.pointerCoordinates) {
      // Teclado: solo entre bloques (reordenar dentro de la zona).
      return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => !String(c.id).startsWith("zone:")) });
    }
    const hits = pointerWithin(args);
    const blockHits = hits.filter((h) => !String(h.id).startsWith("zone:"));
    if (blockHits.length) {
      return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => blockHits.some((h) => h.id === c.id)) });
    }
    return hits.length ? hits : closestCenter(args);
  }, []);

  function dragFromEvent(e: DragStartEvent): ActiveDrag | null {
    const data = e.active.data.current as LibraryDragData | undefined;
    if (data?.kind === "library") return { kind: "library", type: data.type, label: data.label };
    if (data?.kind === "image") return { kind: "image", assetId: data.assetId, label: data.label };
    const found = findBlock(state.doc, String(e.active.id));
    return found ? { kind: "block", id: found.block.id, zone: found.zone, label: blockLabel(found.block.type) } : null;
  }

  const canDrop = (zone: DesignZone): boolean | null => {
    if (!activeDrag) return null;
    if (activeDrag.kind === "block") return activeDrag.zone === zone;
    const type: DesignBlockType = activeDrag.kind === "image" ? "image" : activeDrag.type;
    return canPlaceBlock(type, zone) && zoneBlocks(state.doc, zone).length < zoneLimit(zone);
  };

  /** Zona e índice de destino según sobre qué se soltó. */
  function target(overId: string | number | undefined): { zone: DesignZone; index: number } | null {
    if (overId === undefined) return null;
    const id = String(overId);
    if (id.startsWith("zone:")) {
      const zone = id.slice(5) as DesignZone;
      return { zone, index: zoneBlocks(state.doc, zone).length };
    }
    const found = findBlock(state.doc, id);
    return found ? { zone: found.zone, index: found.index } : null;
  }

  function onDragEnd(e: DragEndEvent) {
    const drag = activeDrag;
    setActiveDrag(null);
    const dest = target(e.over?.id);
    if (!drag || !dest) return;
    if (drag.kind === "block") {
      const from = findBlock(state.doc, drag.id);
      if (!from || from.zone !== dest.zone) return;
      const to = Math.min(dest.index, zoneBlocks(state.doc, dest.zone).length - 1);
      if (to !== from.index) dispatch({ type: "moveBlock", zone: dest.zone, from: from.index, to });
      return;
    }
    const block = drag.kind === "image" ? createBlock("image", newBlockId(), { assetId: drag.assetId }) : createBlock(drag.type, newBlockId());
    if (!canPlaceBlock(block.type, dest.zone)) {
      notify.error(`${blockLabel(block.type)} no va en ${dest.zone === "header" ? "la cabecera" : dest.zone === "footer" ? "el pie" : "el cuerpo"}.`);
      return;
    }
    addToZone(block, [dest.zone], dest.index);
  }

  const position = (id: string | number) => {
    const found = findBlock(state.doc, String(id));
    if (!found) return null;
    return { pos: found.index + 1, total: zoneBlocks(state.doc, found.zone).length };
  };
  const dragLabel = (id: string | number, data: unknown) => {
    const d = data as LibraryDragData | undefined;
    if (d?.label) return d.label;
    const found = findBlock(state.doc, String(id));
    return found ? blockLabel(found.block.type) : "El bloque";
  };
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Tomaste ${dragLabel(active.id, active.data.current)}. Usá las flechas para moverlo, Espacio para soltarlo y Escape para cancelar.`,
    onDragOver: ({ active, over }) => {
      const p = over ? position(over.id) : null;
      return p
        ? moveAnnouncement(dragLabel(active.id, active.data.current), p.pos, p.total)
        : `${dragLabel(active.id, active.data.current)} no está sobre un lugar válido.`;
    },
    onDragEnd: ({ active, over }) => {
      const p = over ? position(over.id) : null;
      return p
        ? `Soltaste ${dragLabel(active.id, active.data.current)} en la posición ${p.pos} de ${p.total}.`
        : `Soltaste ${dragLabel(active.id, active.data.current)}.`;
    },
    onDragCancel: ({ active }) => `Cancelaste el movimiento de ${dragLabel(active.id, active.data.current)}.`,
  };

  // ─── Render ─────────────────────────────────────────────────────────────────
  const selectedBlock = state.selected ? findBlock(state.doc, state.selected.id)?.block ?? null : null;
  const settingsAccent = branding.accentColor || DEFAULT_PDF_ACCENT;
  const OverlayIcon = activeDrag && activeDrag.kind !== "block"
    ? BLOCK_ICONS[DESIGN_BLOCK_CATALOG.find((e) => e.type === (activeDrag.kind === "image" ? "image" : activeDrag.type))?.icon ?? "type"]
    : null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-background text-foreground">
      <DesignerTopbar
        name={state.name}
        nameError={nameError}
        onRename={(name) => dispatch({ type: "rename", name, now: Date.now() })}
        status={status}
        onBack={() => void back()}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: "undo" })}
        onRedo={() => dispatch({ type: "redo" })}
        zoom={zoom}
        onZoom={setZoom}
        onFit={fit}
        onPreview={() => void preview.open({ content: state.doc }, state.name || "Diseño")}
        onSave={() => void save()}
      />
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "Para mover un bloque, presioná Espacio. Movelo con las flechas y presioná Espacio otra vez para soltarlo. Escape cancela.",
          },
        }}
        onDragStart={(e) => setActiveDrag(dragFromEvent(e))}
        onDragCancel={() => setActiveDrag(null)}
        onDragEnd={onDragEnd}
      >
        <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)_18rem]">
          <aside aria-label="Bloques" className="min-h-0 overflow-y-auto overscroll-contain border-r border-border bg-background">
            <BlockLibrary
              onAdd={addType}
              images={
                <ImageLibrary
                  assets={assets}
                  usedIds={usedAssetIds}
                  onUploaded={(a) => setAssets((list) => (list.some((x) => x.id === a.id) ? list : [a, ...list]))}
                  onDeleted={(id) => setAssets((list) => list.filter((x) => x.id !== id))}
                  onAdd={addImage}
                />
              }
            />
          </aside>
          <div
            ref={canvasAreaRef}
            role="region"
            aria-label="Hoja del diseño"
            tabIndex={-1}
            className="min-h-0 overflow-auto bg-grouped px-8 pb-16 pt-12 outline-none"
            onPointerDown={(e) => {
              if (e.target === e.currentTarget) dispatch({ type: "select", target: null });
            }}
          >
            <DesignCanvas
              ctx={ctx}
              selectedId={state.selected?.id ?? null}
              onSelect={(zone, id) => {
                if (state.selected?.id !== id) dispatch({ type: "select", target: { zone, id } });
              }}
              onClearSelection={() => dispatch({ type: "select", target: null })}
              actionsFor={actionsFor}
              canDrop={canDrop}
            />
          </div>
          <aside aria-label="Propiedades" className="min-h-0 overflow-y-auto overscroll-contain border-l border-border bg-background">
            <div className="sticky top-0 z-10 flex h-12 items-center justify-between border-b border-border bg-background/90 px-4 backdrop-blur">
              <h2 className="text-headline">{selectedBlock ? blockLabel(selectedBlock.type) : "Documento"}</h2>
              {selectedBlock ? (
                <Button variant="plain" size="sm" onClick={() => dispatch({ type: "select", target: null })}>
                  Listo
                </Button>
              ) : null}
            </div>
            {selectedBlock ? (
              <BlockProperties
                key={selectedBlock.id}
                block={selectedBlock}
                accent={ctx.accent}
                onChange={(patch, coalesceKey) => dispatch({ type: "updateBlock", id: selectedBlock.id, patch, coalesceKey, now: Date.now() })}
              />
            ) : (
              <DocumentProperties
                doc={state.doc}
                accent={ctx.accent}
                settingsAccent={settingsAccent}
                onChange={(patch, coalesceKey) => dispatch({ type: "updateDocument", patch, coalesceKey, now: Date.now() })}
              />
            )}
          </aside>
        </div>
        <DragOverlay dropAnimation={null}>
          {activeDrag && activeDrag.kind !== "block" && OverlayIcon ? (
            <div className="inline-flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-callout font-medium shadow-float ring-1 ring-black/5">
              <OverlayIcon className="size-4" strokeWidth={1.75} aria-hidden />
              {activeDrag.kind === "library" ? labelOf(activeDrag.type) : "Imagen"}
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>
      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
      <ConflictDialog open={conflict} onReload={reload} onSaveAsCopy={() => void saveAsCopy()} onClose={() => setConflict(false)} />
      {preview.dialog}
    </div>
  );
}
