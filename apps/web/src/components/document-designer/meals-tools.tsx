"use client";

// Lo propio de «Comidas del plan»: elegir cómo se ven (cuatro formas, dibujadas con las comidas que están en la hoja) y con
// qué menú mirar la hoja. El menú es solo para ver: cada plan imprime las suyas.
import { ChevronDown, LoaderCircle } from "lucide-react";
import { MEALS_LAYOUTS, type MealsBlock, type MealsLayout } from "@nutri-bot/core/document-design";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { MEALS_LAYOUT_LABEL } from "@/lib/document-design/meals-layout";
import { cn } from "@/lib/utils";
import { Meals, pageTextStyle, type CanvasContext } from "./canvas-blocks";
import { TOOL_CLASS } from "./property-controls";

/** Ancho de la muestra, en px. */
const THUMB_WIDTH = 168;

export function MealsLooks({ ctx, block, onPick }: { ctx: CanvasContext; block: MealsBlock; onPick: (layout: MealsLayout) => void }) {
  const current = block.layout ?? "list";
  const mini: CanvasContext = { ...ctx, scale: THUMB_WIDTH / ctx.contentWidthPt, editing: undefined };
  return (
    <div role="group" aria-label="Cómo se ven las comidas" className="grid grid-cols-2 gap-x-3 gap-y-2">
      {MEALS_LAYOUTS.map((layout) => (
        <button
          key={layout}
          type="button"
          aria-label={MEALS_LAYOUT_LABEL[layout]}
          aria-pressed={layout === current}
          onClick={() => onPick(layout)}
          className="group/look rounded-xl text-left outline-none press-none"
        >
          <span
            aria-hidden
            className={cn(
              "designer-look block h-36 overflow-hidden rounded-xl bg-white p-2.5 transition-shadow duration-hover group-focus-visible/look:outline group-focus-visible/look:outline-2 group-focus-visible/look:outline-offset-2 group-focus-visible/look:outline-ring",
              layout === current ? "shadow-[0_0_0_2px_hsl(var(--foreground))]" : "shadow-[0_0_0_1px_rgb(0_0_0/0.1)] group-hover/look:shadow-[0_0_0_1.5px_rgb(0_0_0/0.3)]",
            )}
          >
            {/* Las primeras comidas alcanzan para ver la forma. */}
            <span className="block" style={{ ...pageTextStyle(mini), width: THUMB_WIDTH }}>
              <Meals ctx={mini} block={{ ...block, layout, marginTopPt: 0 }} />
            </span>
          </span>
          <span className={cn("mt-1.5 block px-0.5 text-callout", layout === current ? "font-semibold" : "text-muted-foreground")}>{MEALS_LAYOUT_LABEL[layout]}</span>
        </button>
      ))}
    </div>
  );
}

export type MenuOption = { id: string; title: string };
export type SheetMenu = {
  options: readonly MenuOption[];
  /** `null` = el plan de ejemplo. */
  current: string | null;
  loading: boolean;
  onPick: (id: string | null) => void;
};

const SAMPLE = "sample";

/** Con qué se llena la hoja: el plan de ejemplo o un menú propio. */
export function MenuPick({ menu }: { menu: SheetMenu }) {
  const title = menu.options.find((o) => o.id === menu.current)?.title ?? "Ejemplo";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`Ver con: ${title}`} aria-busy={menu.loading} className={cn(TOOL_CLASS, "px-2.5")}>
          <span className="text-muted-foreground">Ver con</span>
          <span className="max-w-36 truncate">{title}</span>
          {menu.loading ? (
            <LoaderCircle className="size-3.5 animate-spin text-tertiary motion-reduce:animate-none" aria-hidden />
          ) : (
            <ChevronDown className="size-3.5 text-tertiary" strokeWidth={2} aria-hidden />
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={10} data-editor-popover className="ink-accent w-72 rounded-2xl !bg-background/95">
        <DropdownMenuLabel className="text-footnote font-normal text-muted-foreground">
          {menu.options.length ? "Elegí un menú tuyo para ver cómo queda. Al imprimir, salen las comidas de cada plan." : "Cuando publiques un menú, vas a poder ver la hoja con él."}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup className="designer-menus max-h-[min(20rem,50dvh)] overflow-y-auto overscroll-contain" value={menu.current ?? SAMPLE} onValueChange={(v) => menu.onPick(v === SAMPLE ? null : v)}>
          <DropdownMenuRadioItem value={SAMPLE}>Ejemplo</DropdownMenuRadioItem>
          {menu.options.map((o) => (
            <DropdownMenuRadioItem key={o.id} value={o.id}>
              <span className="truncate">{o.title}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
