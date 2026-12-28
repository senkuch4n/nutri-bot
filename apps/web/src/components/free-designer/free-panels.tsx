"use client";

// Paneles del lienzo libre: qué se puede agregar, cómo es la hoja y las capas. Lo que se agrega se toca (cae en el medio de
// lo que se ve) o se arrastra hasta su lugar.
import { useRef, type CSSProperties, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useDraggable, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { ImagePlus, Lock, LockOpen, Minus, Shapes, StickyNote, Type, X, type LucideIcon } from "lucide-react";
import {
  FREE_PAPERS, FREE_SHAPES, FREE_TEXTURES, drawFreeLine, drawFreePaper, drawFreeShape, drawFreeTexture,
  type FreeBackground, type FreeElement, type FreePage, type FreeTexture, type HexColor,
} from "@nutri-bot/core/document-design";
import type { DesignRecipe } from "@/app/(panel)/plantillas/disenos/actions";
import type { SwatchOption } from "@/components/document-designer/property-controls";
import { Button } from "@/components/ui";
import { freeFontCss, freeFontWeight } from "@/lib/free-design/fonts";
import { LINE_LABEL, PAPER_LABEL, SHAPE_LABEL, TEXT_PRESETS, elementLabel, lineDraft, paperDraft, shapeDraft, type FreeDraft } from "@/lib/free-design/presets";
import { cn } from "@/lib/utils";
import { AddRecipeSheet } from "./add-recipe-sheet";
import { FreeDrawing, panelAssetSrc } from "./free-page";
import { ColorPick } from "./free-toolbar";

export type FreeDragData = { kind: "draft"; key: string; draft: FreeDraft };

const TILE = "press-none cursor-grab rounded-2xl bg-foreground/[0.04] transition-colors duration-hover hover:bg-foreground/[0.08] active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

function Tile({ id, label, draft, className, onAdd, children }: { id: string; label: string; draft: FreeDraft; className?: string; onAdd: (draft: FreeDraft) => void; children: ReactNode }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `libre:${id}`, data: { kind: "draft", key: id, draft } satisfies FreeDragData });
  return (
    <button ref={setNodeRef} type="button" {...listeners} aria-label={`Agregar ${label.toLowerCase()}`} title={label} onClick={() => onAdd(draft)} className={cn(TILE, isDragging && "opacity-40", className)}>
      {children}
    </button>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 text-headline">{title}</h2>
      {children}
    </section>
  );
}

/** Dibujo de una muestra, con su tamaño real achicado. */
export function DraftPreview({ draft, size }: { draft: FreeDraft; size: number }) {
  const k = size / Math.max(draft.w, draft.h);
  const paths = draft.type === "shape" ? drawFreeShape(draft) : draft.type === "paper" ? drawFreePaper(draft) : draft.type === "line" ? drawFreeLine(draft) : null;
  if (!paths) return null;
  return (
    <span aria-hidden className="relative block shrink-0" style={{ width: draft.w * k, height: draft.h * k, transform: draft.rotation ? `rotate(${draft.rotation}deg)` : undefined }}>
      <FreeDrawing paths={paths} w={draft.w} h={draft.h} opacity={draft.opacity} />
    </span>
  );
}

const textStyle = ({ draft }: (typeof TEXT_PRESETS)[number]): CSSProperties => ({
  fontFamily: freeFontCss(draft.font),
  fontWeight: freeFontWeight(draft.font, draft.bold),
  fontSize: draft.size > 40 ? 26 : draft.font === "caveat" ? 24 : draft.bold ? 17 : 14,
  lineHeight: 1.2,
});

/** Muestra de papel más chica que el original: los renglones se tienen que notar. */
const paperSample = (paper: (typeof FREE_PAPERS)[number]) => {
  const draft = paperDraft(paper);
  return paper === "tape" ? draft : { ...draft, w: 110, h: 124, gap: 15 };
};

export function AddPanel({ accent, onAdd, onRecipe }: { accent: HexColor; onAdd: (draft: FreeDraft) => void; onRecipe: (recipe: DesignRecipe) => Promise<boolean> }) {
  return (
    <div className="space-y-7 px-5 pb-10 pt-4">
      <Section title="Receta">
        <AddRecipeSheet className={TILE} onPick={onRecipe} />
      </Section>
      <Section title="Texto">
        <div className="grid grid-cols-2 gap-2">
          {TEXT_PRESETS.map((preset) => (
            <Tile key={preset.key} id={preset.key} label={preset.label} draft={preset.draft} onAdd={onAdd} className={cn("flex h-14 items-center px-4 text-left", preset.key === "title" && "col-span-2 h-16")}>
              <span style={textStyle(preset)}>
                {preset.key === "bullets" ? "• Lista" : preset.key === "steps" ? "1. Pasos" : preset.label}
              </span>
            </Tile>
          ))}
        </div>
      </Section>
      <Section title="Papeles">
        <div className="grid grid-cols-3 gap-2">
          {FREE_PAPERS.map((paper) => (
            <Tile key={paper} id={paper} label={PAPER_LABEL[paper]} draft={paperDraft(paper)} onAdd={onAdd} className="grid aspect-square place-items-center">
              <DraftPreview draft={paperSample(paper)} size={52} />
            </Tile>
          ))}
        </div>
      </Section>
      <Section title="Formas">
        <div className="grid grid-cols-4 gap-2">
          {FREE_SHAPES.map((shape) => (
            <Tile key={shape} id={shape} label={SHAPE_LABEL[shape]} draft={shapeDraft(shape, accent)} onAdd={onAdd} className="grid aspect-square place-items-center">
              <DraftPreview draft={{ ...shapeDraft(shape, "#1D2B24"), radius: shape === "rect" ? 24 : 0 }} size={28} />
            </Tile>
          ))}
        </div>
      </Section>
      <Section title="Líneas">
        <div className="grid grid-cols-3 gap-2">
          {(["solid", "dashed", "dotted"] as const).map((dash) => (
            <Tile key={dash} id={dash} label={`Línea ${LINE_LABEL[dash].toLowerCase()}`} draft={lineDraft(dash)} onAdd={onAdd} className="grid h-12 place-items-center">
              <DraftPreview draft={{ ...lineDraft(dash), w: 48 }} size={48} />
            </Tile>
          ))}
        </div>
      </Section>
    </div>
  );
}

const TEXTURE_LABEL: Record<FreeTexture, string> = { none: "Lisa", paper: "Papel", linen: "Lino", dots: "Puntos", grid: "Cuadros" };
const PAPER_COLORS: readonly SwatchOption[] = [["#FFFFFF", "Blanco"], ["#F6F1E7", "Crema"], ["#EDE5D8", "Arena"], ["#E3EEE6", "Menta"], ["#F7E4DB", "Durazno"], ["#E6EBF5", "Celeste"], ["#F3E6EE", "Rosa"], ["#1F3D2E", "Verde oscuro"]].map(([value, label]) => ({ value: value!, label: label!, css: value! }));

export function PagePanel({ page, index, colors, onChange, onImages }: { page: FreePage; index: number; colors: readonly SwatchOption[]; onChange: (patch: Partial<FreeBackground>, key?: string) => void; onImages: () => void }) {
  const { color, texture, assetId } = page.background;
  const all = [...PAPER_COLORS, ...colors].filter((c, i, list) => list.findIndex((x) => x.value === c.value) === i);
  return (
    <div className="space-y-7 px-5 pb-10 pt-4">
      <Section title={`Fondo de la hoja ${index + 1}`}>
        <ColorPick label="Color de la hoja" value={color} colors={all} onChange={(v, custom) => v && onChange({ color: v }, custom ? "fondo" : undefined)} />
      </Section>
      <Section title="Textura">
        <div role="group" aria-label="Textura" className="grid grid-cols-3 gap-2">
          {FREE_TEXTURES.map((t) => (
            <button key={t} type="button" aria-pressed={t === texture} onClick={() => onChange({ texture: t })} className="group press-none text-left focus-visible:outline-none">
              <span className={cn("relative block h-16 overflow-hidden rounded-2xl ring-1 ring-inset ring-border transition-shadow duration-hover group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-1 group-focus-visible:outline-ring", t === texture && "ring-2 ring-foreground")} style={{ background: color }}>
                <span className="absolute left-0 top-0 block size-[200px]">
                  <FreeDrawing paths={TEXTURE_SAMPLES[t]} w={200} h={200} />
                </span>
              </span>
              <span className="mt-1 block text-center text-footnote">{TEXTURE_LABEL[t]}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Imagen de fondo">
        {assetId ? (
          <div className="relative overflow-hidden rounded-2xl bg-foreground/[0.04]">
            {/* eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel */}
            <img src={panelAssetSrc(assetId)} alt="" className="h-36 w-full object-cover" />
            <button type="button" aria-label="Quitar la imagen de fondo" onClick={() => onChange({ assetId: null })} className="absolute right-2 top-2 grid size-9 place-items-center rounded-full bg-background/90 shadow-card press-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
              <X className="size-4" strokeWidth={2} aria-hidden />
            </button>
          </div>
        ) : (
          <>
            <p className="mb-3 text-pretty text-subheadline text-muted-foreground">Agregá una foto y, en su barra, tocá «Usar de fondo de la hoja».</p>
            <Button type="button" variant="secondary" onClick={onImages}>
              <ImagePlus aria-hidden />
              Ir a Fotos
            </Button>
          </>
        )}
      </Section>
    </div>
  );
}
const TEXTURE_SAMPLES = Object.fromEntries(FREE_TEXTURES.map((t) => [t, drawFreeTexture(t, 200, 200).map((p) => (t === "paper" && p.opacity ? { ...p, opacity: p.opacity * 0.6 } : p))])) as Record<FreeTexture, ReturnType<typeof drawFreeTexture>>;

const ICON: Record<FreeElement["type"], LucideIcon> = { text: Type, image: ImagePlus, shape: Shapes, line: Minus, paper: StickyNote };

export function LayersPanel({ page, selected, onSelect, onMove, onLock }: {
  page: FreePage;
  selected: readonly string[];
  onSelect: (id: string, add: boolean) => void;
  /** Lleva `id` al lugar que ocupa `over`. */
  onMove: (id: string, over: string) => void;
  onLock: (id: string, locked: boolean) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }));
  // Arriba en la lista = adelante en la hoja.
  const list = [...page.elements].reverse();
  if (!list.length) return <p className="px-5 pt-6 text-pretty text-body text-muted-foreground">Todavía no hay nada en esta hoja. Lo que agregues aparece acá, de adelante para atrás.</p>;
  return (
    <div className="px-2 pb-10 pt-4">
      <DndContext
        id="capas"
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => {
          if (over && active.id !== over.id) onMove(String(active.id), String(over.id));
        }}
        accessibility={{ screenReaderInstructions: { draggable: "Con Espacio la agarrás, con las flechas la movés y con Espacio la soltás." }, announcements: LAYER_ANNOUNCEMENTS }}
      >
        <SortableContext items={list.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
          <ul aria-label="Capas, de adelante para atrás">
            {list.map((el) => (
              <Layer key={el.id} el={el} selected={selected.includes(el.id)} onSelect={onSelect} onLock={onLock} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </div>
  );
}

const LAYER_ANNOUNCEMENTS = {
  onDragStart: () => "Capa agarrada.",
  onDragOver: () => undefined,
  onDragEnd: () => "Capa en su lugar.",
  onDragCancel: () => "La capa volvió a donde estaba.",
};

function Layer({ el, selected, onSelect, onLock }: { el: FreeElement; selected: boolean; onSelect: (id: string, add: boolean) => void; onLock: (id: string, locked: boolean) => void }) {
  const { setNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({ id: el.id });
  const row = useRef<HTMLButtonElement>(null);
  const Icon = ICON[el.type];
  return (
    <li ref={setNodeRef} style={{ transform: transform ? `translate3d(0, ${transform.y}px, 0)` : undefined, transition }} className={cn("group/layer relative", isDragging && "z-10")}>
      <button
        ref={row}
        type="button"
        {...listeners}
        aria-describedby={attributes["aria-describedby"]}
        aria-pressed={selected}
        onClick={(e) => onSelect(el.id, e.shiftKey || e.metaKey)}
        className={cn(
          "flex h-11 w-full items-center gap-3 rounded-xl pl-3 pr-12 text-left text-callout press-none transition-colors duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          selected && "bg-foreground/[0.07]",
          isDragging && "bg-background shadow-card",
        )}
      >
        {el.type === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel
          <img src={panelAssetSrc(el.assetId)} alt="" draggable={false} className="size-6 shrink-0 rounded object-contain" />
        ) : (
          <Icon className="mx-[3px] size-[1.125rem] shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        )}
        <span className={cn("min-w-0 flex-1 truncate", el.group && "text-muted-foreground")}>{elementLabel(el)}</span>
      </button>
      <button
        type="button"
        aria-label={el.locked ? `Desbloquear ${elementLabel(el)}` : `Bloquear ${elementLabel(el)}`}
        onClick={() => onLock(el.id, !el.locked)}
        className={cn("absolute right-1 top-1 grid size-9 place-items-center rounded-lg press-none text-muted-foreground transition-opacity duration-hover hover:text-foreground focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring group-hover/layer:opacity-100 [@media(hover:none)]:opacity-100", !el.locked && "opacity-0")}
      >
        {el.locked ? <Lock className="size-4" strokeWidth={1.75} aria-hidden /> : <LockOpen className="size-4" strokeWidth={1.75} aria-hidden />}
      </button>
    </li>
  );
}
