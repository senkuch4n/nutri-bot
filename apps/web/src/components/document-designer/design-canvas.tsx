"use client";

// HU-032a-2 (SDD 8.3, frames 9:2092–9:3141): hoja A4 (595 × 842 px × zoom) que crece si el contenido es
// más largo, con los márgenes visibles y tres zonas: cabecera (fila), cuerpo (lista) y pie (fila,
// abajo como en el PDF). Cada zona es un SortableContext; también es destino de soltar (zona vacía o
// "al final"). Los bloques se dibujan con canvas-blocks.tsx.
import type { ReactNode } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, horizontalListSortingStrategy, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { DesignBlock, DesignZone, ZoneBlock } from "@nutri-bot/core/document-design";
import { cn } from "@/lib/utils";
import { BlockChrome, type BlockChromeActions } from "./block-chrome";
import { blockLabel } from "./block-properties";
import {
  A4_PT,
  CanvasBodyBlock,
  CanvasZoneBlock,
  accentRuleStyle,
  footerStyle,
  headerBandStyle,
  pagePaddingStyle,
  pageTextStyle,
  zoneRowStyle,
  type CanvasContext,
} from "./canvas-blocks";

const ZONE_LABEL: Record<DesignZone, string> = { header: "Cabecera", body: "Cuerpo", footer: "Pie" };
const ZONE_HINT: Record<DesignZone, string> = {
  header: "Cabecera vacía: soltá acá el logo, tus datos o un texto",
  body: "Arrastrá bloques acá o elegilos del panel de la izquierda",
  footer: "Pie vacío: soltá acá el texto del pie o el número de página",
};

function Zone({
  zone,
  blocks,
  row,
  style,
  children,
  dropAllowed,
}: {
  zone: DesignZone;
  blocks: readonly DesignBlock[];
  row: boolean;
  style?: React.CSSProperties;
  children: ReactNode;
  /** Mientras se arrastra: ¿se puede soltar el bloque arrastrado en esta zona? (null = no se arrastra nada) */
  dropAllowed: boolean | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `zone:${zone}`, data: { zone } });
  return (
    <div
      ref={setNodeRef}
      data-zone={zone}
      aria-label={ZONE_LABEL[zone]}
      role="group"
      className={cn(
        "relative rounded-[3px] outline-1 outline-offset-2 transition-[outline-color,background-color] duration-hover",
        dropAllowed === true && "outline-dashed outline-primary/50",
        dropAllowed === true && isOver && "bg-primary-soft/60",
        dropAllowed === false && "opacity-50",
      )}
      style={style}
    >
      <SortableContext items={blocks.map((b) => b.id)} strategy={row ? horizontalListSortingStrategy : verticalListSortingStrategy}>
        {blocks.length ? (
          children
        ) : (
          <p className="grid min-h-10 place-items-center rounded-[3px] border border-dashed border-input/60 px-3 py-2 text-center font-sans text-footnote text-muted-foreground">
            {ZONE_HINT[zone]}
          </p>
        )}
      </SortableContext>
    </div>
  );
}

export function DesignCanvas({
  ctx,
  selectedId,
  onSelect,
  onClearSelection,
  actionsFor,
  canDrop,
}: {
  ctx: CanvasContext;
  selectedId: string | null;
  onSelect: (zone: DesignZone, id: string) => void;
  onClearSelection: () => void;
  actionsFor: (zone: DesignZone, id: string) => BlockChromeActions;
  /** Durante un arrastre: si el bloque arrastrado se puede soltar en la zona; null si no hay arrastre. */
  canDrop: (zone: DesignZone) => boolean | null;
}) {
  const { header, body, footer, page } = ctx.design;
  const m = page.marginsPt;
  const s = ctx.scale;

  const zoneItem = (zone: DesignZone, b: ZoneBlock, count: number) => (
    <div key={b.id} style={count > 1 ? { flexShrink: 1, minWidth: 0 } : { flexGrow: 1 }}>
      <BlockChrome
        id={b.id}
        label={blockLabel(b.type)}
        selected={selectedId === b.id}
        onSelect={() => onSelect(zone, b.id)}
        actions={actionsFor(zone, b.id)}
      >
        <CanvasZoneBlock ctx={ctx} block={b} />
      </BlockChrome>
    </div>
  );

  return (
    <div
      className="relative mx-auto bg-white shadow-modal ring-1 ring-black/5"
      // En el editor el pie siempre reserva su lugar (aunque esté vacío, se ve su zona para soltar).
      style={{ ...pageTextStyle(ctx), ...pagePaddingStyle(ctx), paddingBottom: (m.bottom + 36) * s, width: A4_PT.width * s, minHeight: A4_PT.height * s }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClearSelection();
      }}
    >
      {/* Márgenes visibles (solo en el editor). */}
      <div
        aria-hidden
        className="pointer-events-none absolute border border-dashed border-sky-400/40"
        style={{ top: m.top * s, left: m.left * s, right: m.right * s, bottom: m.bottom * s }}
      />

      <Zone zone="header" blocks={header.blocks} row dropAllowed={canDrop("header")} style={{ ...headerBandStyle(ctx), marginBottom: 8 * s }}>
        <div style={zoneRowStyle(ctx, header.blocks)}>{header.blocks.map((b) => zoneItem("header", b, header.blocks.length))}</div>
        {header.accentRule ? <div style={accentRuleStyle(ctx)} /> : null}
      </Zone>
      {!header.blocks.length && header.accentRule ? <div style={{ ...accentRuleStyle(ctx), marginTop: 0, marginBottom: 8 * s }} /> : null}

      <Zone zone="body" blocks={body.blocks} row={false} dropAllowed={canDrop("body")} style={{ minHeight: 120 * s }}>
        {body.blocks.map((b) => (
          <BlockChrome
            key={b.id}
            id={b.id}
            label={blockLabel(b.type)}
            selected={selectedId === b.id}
            onSelect={() => onSelect("body", b.id)}
            actions={actionsFor("body", b.id)}
          >
            {/* El padding mínimo deja algo que tocar en bloques sin alto (Espacio chico, Separador). */}
            <div style={{ minHeight: 6 }}>
              <CanvasBodyBlock ctx={ctx} block={b} />
            </div>
          </BlockChrome>
        ))}
      </Zone>

      <div style={footerStyle(ctx)}>
        <Zone zone="footer" blocks={footer.blocks} row dropAllowed={canDrop("footer")}>
          <div style={zoneRowStyle(ctx, footer.blocks)}>{footer.blocks.map((b) => zoneItem("footer", b, footer.blocks.length))}</div>
        </Zone>
      </div>
    </div>
  );
}
