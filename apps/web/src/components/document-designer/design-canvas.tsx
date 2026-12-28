"use client";

// HU-032a-2 (SDD 8.3): hoja A4 (595 × 842 px × zoom) que crece si el contenido es más largo, con tres zonas: cabecera
// (fila), cuerpo (lista) y pie (fila, abajo como en el PDF). Los bloques se dibujan con canvas-blocks.tsx. Mientras se
// arrastra, la hoja no se mueve: una línea marca el hueco donde va a caer.
import type { ReactNode, Ref } from "react";
import { AnimatePresence, m, useReducedMotionConfig } from "motion/react";
import type { DesignBlock, DesignZone, ZoneBlock } from "@nutri-bot/core/document-design";
import type { DropLine } from "@/lib/document-design/canvas-geometry";
import { fades, springs } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { BlockChrome, type BlockResize } from "./block-chrome";
import { blockLabel } from "./block-toolbar";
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
import "./designer.css";

const ZONE_LABEL: Record<DesignZone, string> = { header: "Cabecera", body: "Cuerpo", footer: "Pie" };
const ZONE_HINT: Record<DesignZone, string> = {
  header: "Cabecera: el logo, tus datos o un texto",
  body: "Arrastrá un bloque hasta acá, o tocalo en la lista",
  footer: "Pie: un texto o el número de página",
};

function Zone({ zone, blocks, style, children }: { zone: DesignZone; blocks: readonly DesignBlock[]; style?: React.CSSProperties; children: ReactNode }) {
  return (
    <div data-zone={zone} role="group" aria-label={ZONE_LABEL[zone]} className="relative" style={style}>
      {blocks.length ? (
        children
      ) : (
        <p className="pointer-events-none grid min-h-12 place-items-center rounded-xl bg-black/[0.03] px-3 py-2 text-center font-sans text-footnote text-muted-foreground">{ZONE_HINT[zone]}</p>
      )}
    </div>
  );
}

function resizeOf(block: DesignBlock): BlockResize | null {
  if (block.type === "image") return { kind: "width", value: block.widthPct, align: block.align };
  if (block.type === "logo") return { kind: "height", value: block.heightPt, min: 16, max: 96 };
  if (block.type === "spacer") return { kind: "height", value: block.heightPt, min: 4, max: 120 };
  return null;
}

export function DesignCanvas({ ctx, sheetRef, selectedId, dragging, drop, canEdit, onSelect, onEdit, onResize, onClearSelection, onHeader }: {
  ctx: CanvasContext;
  sheetRef: Ref<HTMLDivElement>;
  selectedId: string | null;
  dragging: boolean;
  /** Hueco marcado, en px de la hoja. */
  drop: DropLine | null;
  canEdit: (block: DesignBlock) => boolean;
  onSelect: (zone: DesignZone, id: string) => void;
  onEdit: (id: string, caret: number | null) => void;
  onResize: (block: DesignBlock, value: number, gesture: string) => void;
  onClearSelection: () => void;
  /** Tocaron el fondo de la cabecera: su color se cambia en «Estilo». */
  onHeader: () => void;
}) {
  const { header, body, footer, page } = ctx.design;
  const s = ctx.scale;
  const reduced = useReducedMotionConfig();
  const order = [header, body, footer].map((z) => z.blocks.map((b) => b.id).join()).join("|");

  const chrome = (zone: DesignZone, b: DesignBlock, children: ReactNode) => (
    <BlockChrome
      id={b.id}
      label={blockLabel(b.type)}
      selected={selectedId === b.id}
      editing={ctx.editing?.id === b.id}
      dragging={dragging}
      scale={s}
      order={order}
      resize={resizeOf(b)}
      onSelect={() => onSelect(zone, b.id)}
      onEdit={canEdit(b) ? (caret) => onEdit(b.id, caret) : null}
      onResize={(value, gesture) => onResize(b, value, gesture)}
    >
      {children}
    </BlockChrome>
  );
  const zoneItem = (zone: DesignZone, b: ZoneBlock, count: number) => (
    <div key={b.id} style={count > 1 ? { flexShrink: 1, minWidth: 0 } : { flexGrow: 1 }}>
      {chrome(zone, b, <CanvasZoneBlock ctx={ctx} block={b} />)}
    </div>
  );

  return (
    <div
      ref={sheetRef}
      data-sheet
      className={cn("relative mx-auto bg-white shadow-modal ring-1 ring-black/5", dragging && "cursor-grabbing [&_*]:!cursor-grabbing")}
      // En el editor el pie siempre reserva su lugar (aunque esté vacío, se ve dónde va).
      style={{ ...pageTextStyle(ctx), ...pagePaddingStyle(ctx), paddingBottom: (page.marginsPt.bottom + 36) * s, width: A4_PT.width * s, minHeight: A4_PT.height * s }}
      onPointerDown={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest("[data-block-id]")) return;
        onClearSelection();
        if (target.closest("[data-zone=header]") && header.background !== "none") onHeader();
      }}
    >
      <Zone zone="header" blocks={header.blocks} style={{ ...headerBandStyle(ctx), marginBottom: 8 * s }}>
        <div style={zoneRowStyle(ctx, header.blocks)}>{header.blocks.map((b) => zoneItem("header", b, header.blocks.length))}</div>
        {header.accentRule ? <div style={accentRuleStyle(ctx)} /> : null}
      </Zone>
      {!header.blocks.length && header.accentRule ? <div style={{ ...accentRuleStyle(ctx), marginTop: 0, marginBottom: 8 * s }} /> : null}

      <Zone zone="body" blocks={body.blocks} style={{ minHeight: 48 * s }}>
        {body.blocks.map((b) => (
          <div key={b.id}>
            {chrome(
              "body",
              b,
              // El alto mínimo deja algo que tocar en bloques sin alto (Espacio chico, Separador).
              <div style={{ minHeight: 6 }}>
                <CanvasBodyBlock ctx={ctx} block={b} />
              </div>,
            )}
          </div>
        ))}
      </Zone>

      <div style={footerStyle(ctx)}>
        <Zone zone="footer" blocks={footer.blocks}>
          <div style={zoneRowStyle(ctx, footer.blocks)}>{footer.blocks.map((b) => zoneItem("footer", b, footer.blocks.length))}</div>
        </Zone>
      </div>

      <AnimatePresence>
        {drop ? (
          <m.div
            aria-hidden
            key={drop.vertical ? "vertical" : "horizontal"}
            className="designer-drop left-0 top-0"
            data-vertical={drop.vertical ? "" : undefined}
            style={drop.vertical ? { width: 3, height: drop.length, marginLeft: -1.5 } : { height: 3, width: drop.length, marginTop: -1.5 }}
            initial={{ opacity: 0, x: drop.x, y: drop.y }}
            animate={{ opacity: 1, x: drop.x, y: drop.y }}
            exit={{ opacity: 0, transition: fades.fast }}
            transition={reduced ? { duration: 0 } : springs.quick}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
