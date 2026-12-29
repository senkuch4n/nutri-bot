"use client";

// Panel de bloques: el catálogo agrupado. Un toque (o Enter) lo agrega debajo del bloque elegido; con el puntero se
// arrastra hasta el lugar justo de la hoja. Los que ya están en la hoja lo dicen, y un toque lleva a ellos.
import { useDraggable } from "@dnd-kit/core";
import {
  AlignLeft,
  Badge as BadgeIcon,
  Calendar,
  ClipboardList,
  FileText,
  Hash,
  Heading,
  IdCard,
  Image as ImageIcon,
  Minus,
  MoveVertical,
  PanelTop,
  Plus,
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
const ICONS: Record<string, LucideIcon> = {
  heading: Heading,
  "user-round": UserRound,
  calendar: Calendar,
  "clipboard-list": ClipboardList,
  "panel-top": PanelTop,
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
export const blockIcon = (type: DesignBlockType): LucideIcon => ICONS[DESIGN_BLOCK_CATALOG.find((e) => e.type === type)?.icon ?? "type"] ?? Type;

const GROUPS: { key: BlockCatalogEntry["group"]; title: string }[] = [
  { key: "content", title: "Para escribir y ordenar" },
  { key: "plan", title: "Del plan" },
  { key: "headerFooter", title: "Cabecera y pie" },
];
/** Se pueden repetir: no hace falta avisar que ya hay uno. */
const REPEATABLE: ReadonlySet<DesignBlockType> = new Set(["text", "divider", "spacer", "image"]);

export type LibraryDragData = { kind: "library"; type: DesignBlockType } | { kind: "image"; assetId: string };

function LibraryItem({ entry, used, onAdd, onShow }: { entry: BlockCatalogEntry; used: boolean; onAdd: (type: DesignBlockType) => void; onShow: (type: DesignBlockType) => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `lib:${entry.type}`, data: { kind: "library", type: entry.type } satisfies LibraryDragData });
  const Icon = blockIcon(entry.type);
  return (
    <li>
      <button
        ref={setNodeRef}
        type="button"
        {...listeners}
        onClick={() => (used ? onShow(entry.type) : onAdd(entry.type))}
        aria-label={used ? `${entry.label}: ver en la hoja` : `Agregar ${entry.label}`}
        className={cn(
          "group/item flex min-h-11 w-full cursor-grab items-center gap-3 rounded-xl px-3 text-left text-callout press-none transition-colors duration-hover hover:bg-overlay-hover active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
          isDragging && "opacity-40",
        )}
      >
        <Icon className="size-[1.125rem] shrink-0 text-muted-foreground transition-colors duration-hover group-hover/item:text-foreground" strokeWidth={1.75} aria-hidden />
        <span className="min-w-0 flex-1 truncate">{entry.label}</span>
        {used ? (
          <span className="text-footnote text-tertiary">En la hoja</span>
        ) : (
          <Plus className="hidden size-4 shrink-0 text-muted-foreground group-hover/item:block group-focus-visible/item:block" strokeWidth={2} aria-hidden />
        )}
      </button>
    </li>
  );
}

export function BlockLibrary({ used, onAdd, onShow }: { used: ReadonlySet<DesignBlockType>; onAdd: (type: DesignBlockType) => void; onShow: (type: DesignBlockType) => void }) {
  return (
    <div className="space-y-6 px-2 pb-10 pt-4">
      {GROUPS.map((g) => (
        <section key={g.key} aria-labelledby={`library-${g.key}`}>
          <h2 id={`library-${g.key}`} className="mb-1 px-3 text-headline">
            {g.title}
          </h2>
          <ul>
            {DESIGN_BLOCK_CATALOG.filter((e) => e.group === g.key && e.type !== "image").map((entry) => (
              <LibraryItem key={entry.type} entry={entry} used={used.has(entry.type) && !REPEATABLE.has(entry.type)} onAdd={onAdd} onShow={onShow} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
