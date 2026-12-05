"use client";

// HU-032a-2 (SDD 8.3, frame 9:2092): panel izquierdo. Bloques del catálogo agrupados ("Del plan",
// "Contenido", "Cabecera y pie") e "Imágenes". Un clic (o Enter/Espacio) agrega el bloque al final de la
// zona válida; con el puntero también se arrastra al lienzo. El arrastre con teclado es solo para
// reordenar en el lienzo (acá Enter/Espacio = agregar).
import type { PointerEventHandler, ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import {
  AlignLeft,
  Badge as BadgeIcon,
  Calendar,
  FileText,
  Hash,
  Heading,
  IdCard,
  Image as ImageIcon,
  Minus,
  MoveVertical,
  Signature,
  StickyNote,
  Type,
  UserRound,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { DESIGN_BLOCK_CATALOG, type BlockCatalogEntry, type DesignBlockType } from "@nutri-bot/core/document-design";
import { cn } from "@/lib/utils";

/** Nombre lucide del catálogo (core) → componente. */
export const BLOCK_ICONS: Record<string, LucideIcon> = {
  heading: Heading,
  "user-round": UserRound,
  calendar: Calendar,
  utensils: Utensils,
  "file-text": FileText,
  "sticky-note": StickyNote,
  signature: Signature,
  type: Type,
  image: ImageIcon,
  minus: Minus,
  "move-vertical": MoveVertical,
  badge: BadgeIcon,
  "id-card": IdCard,
  "align-left": AlignLeft,
  hash: Hash,
};

const GROUPS: { key: BlockCatalogEntry["group"]; title: string }[] = [
  { key: "plan", title: "Del plan" },
  { key: "content", title: "Contenido" },
  { key: "headerFooter", title: "Cabecera y pie" },
];

export type LibraryDragData = { kind: "library"; type: DesignBlockType; label: string } | { kind: "image"; assetId: string; label: string };

function LibraryItem({ entry, onAdd }: { entry: BlockCatalogEntry; onAdd: (type: DesignBlockType) => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `lib:${entry.type}`,
    data: { kind: "library", type: entry.type, label: entry.label } satisfies LibraryDragData,
  });
  const Icon = BLOCK_ICONS[entry.icon] ?? Type;
  return (
    <li>
      <button
        ref={setNodeRef}
        type="button"
        // Solo el puntero arrastra: Enter/Espacio quedan para "agregar" (onClick).
        onPointerDown={listeners?.onPointerDown as PointerEventHandler<HTMLButtonElement> | undefined}
        onClick={() => onAdd(entry.type)}
        aria-label={`Agregar ${entry.label}`}
        className={cn(
          "flex min-h-10 w-full cursor-grab items-center gap-2.5 rounded-lg px-2.5 text-left text-callout press-none transition-colors duration-hover hover:bg-overlay-hover active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
          isDragging && "opacity-40",
        )}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-secondary">
          <Icon className="size-4" strokeWidth={1.75} aria-hidden />
        </span>
        <span className="min-w-0 truncate">{entry.label}</span>
      </button>
    </li>
  );
}

export function BlockLibrary({ onAdd, images }: { onAdd: (type: DesignBlockType) => void; images: ReactNode }) {
  return (
    <div className="space-y-5 p-3">
      {GROUPS.map((g) => (
        <section key={g.key} aria-labelledby={`library-${g.key}`}>
          <h2 id={`library-${g.key}`} className="mb-1 px-2.5 text-footnote font-semibold uppercase tracking-wide text-muted-foreground">
            {g.title}
          </h2>
          <ul className="space-y-0.5">
            {DESIGN_BLOCK_CATALOG.filter((e) => e.group === g.key && e.type !== "image").map((entry) => (
              <LibraryItem key={entry.type} entry={entry} onAdd={onAdd} />
            ))}
          </ul>
        </section>
      ))}
      <section aria-labelledby="library-images">
        <h2 id="library-images" className="mb-1 px-2.5 text-footnote font-semibold uppercase tracking-wide text-muted-foreground">
          Imágenes
        </h2>
        {images}
      </section>
    </div>
  );
}
