"use client";

// Barra de lo elegido en el lienzo libre. Si son varios del mismo tipo, cada control los cambia a todos.
import type { ReactNode } from "react";
import {
  AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignJustify, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical,
  Bold, ChevronDown, Copy, Droplet, FlipHorizontal2, Group, Image as ImageIcon, Layers, List, ListOrdered, Lock, LockOpen, Shapes, Trash2, Type, Underline, UnfoldVertical, Ungroup,
} from "lucide-react";
import type { FreeDesign, FreeElement, FreeImage, FreeLine, FreePaper, FreeShape, FreeText, HexColor } from "@nutri-bot/core/document-design";
import { FREE_LIMITS } from "@nutri-bot/core/document-design";
import type { CanvasAsset } from "@/components/document-designer/canvas-blocks";
import { DESIGN_PALETTE, SliderProp, Stepper, SwitchProp, Swatches, ToolButton, ToolPopover, type SwatchOption } from "@/components/document-designer/property-controls";
import type { Reorder } from "@/lib/free-design/editor";
import { FREE_FONTS, FREE_FONT_LIST, freeFontCss, freeFontWeight } from "@/lib/free-design/fonts";
import type { AlignTo } from "@/lib/free-design/geometry";
import { PAPER_LABEL } from "@/lib/free-design/presets";
import { cn } from "@/lib/utils";
import { panelAssetSrc } from "./free-page";

const BASIC: readonly SwatchOption[] = [
  { value: "#1D2B24", label: "Tinta", css: "#1D2B24" },
  { value: "#FFFFFF", label: "Blanco", css: "#FFFFFF" },
  { value: "#6E6E73", label: "Gris", css: "#6E6E73" },
];

/** Los colores que ya usa el diseño van primero: así queda parejo sin buscar el mismo dos veces. */
export function designColors(doc: FreeDesign, accent: string): SwatchOption[] {
  const used = new Set<string>();
  for (const page of doc.pages) {
    used.add(page.background.color);
    for (const el of page.elements) {
      if (el.type === "text" || el.type === "line" || el.type === "paper") used.add(el.color);
      else if (el.type === "shape") for (const c of [el.fill, el.stroke]) if (c) used.add(c);
    }
  }
  const known = [...BASIC, { value: accent.toUpperCase(), label: "El de Ajustes", css: accent }, ...DESIGN_PALETTE];
  const own = [...used].map((c) => c.toUpperCase()).filter((c) => !known.some((k) => k.value === c)).slice(0, 8);
  const all = [...own.map((c) => ({ value: c, label: `Del diseño ${c}`, css: c })), ...known];
  return all.filter((o, i) => all.findIndex((x) => x.value === o.value) === i);
}

export function ColorPick({ label, value, colors, allowNone, onChange }: { label: string; value: HexColor | null; colors: readonly SwatchOption[]; allowNone?: boolean; onChange: (v: HexColor | null, custom: boolean) => void }) {
  return (
    <Swatches
      label={label}
      value={value?.toUpperCase() ?? "none"}
      options={[...(allowNone ? [{ value: "none", label: "Sin color", css: null }] : []), ...colors]}
      custom={value ?? "#1D2B24"}
      onPick={(v) => onChange(v === "none" ? null : (v as HexColor), false)}
      onCustom={(hex) => onChange(hex, true)}
    />
  );
}

const Dot = ({ color }: { color: string | null }) => (
  <span aria-hidden className="size-5 rounded-full ring-1 ring-inset ring-black/15" style={{ background: color ?? "linear-gradient(to top right, #fff 46%, #d9434b 46%, #d9434b 54%, #fff 54%)" }} />
);

const Divider = () => <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-border" />;

export type ToolbarActions = {
  /** Cambia los elegidos. Con `key`, los seguidos se deshacen juntos. */
  update: (fn: (el: FreeElement) => FreeElement, key?: string) => void;
  order: (to: Reorder) => void;
  align: (to: AlignTo) => void;
  group: (() => void) | null;
  ungroup: (() => void) | null;
  lock: (locked: boolean) => void;
  duplicate: () => void;
  remove: () => void;
  asBackground: (() => void) | null;
};

const ALIGN = [["left", "A la izquierda", AlignLeft], ["center", "Al centro", AlignCenter], ["right", "A la derecha", AlignRight], ["justify", "Justificado", AlignJustify]] as const;
const LISTS = [["none", "Sin lista", Type], ["bullet", "Con puntos", List], ["number", "Con números", ListOrdered]] as const;
const PLACES: readonly (readonly [AlignTo, string, typeof AlignLeft])[] = [
  ["left", "Izquierda", AlignStartVertical], ["centerX", "Centro", AlignCenterVertical], ["right", "Derecha", AlignEndVertical],
  ["top", "Arriba", AlignStartHorizontal], ["centerY", "Medio", AlignCenterHorizontal], ["bottom", "Abajo", AlignEndHorizontal],
];
const ORDERS: readonly (readonly [Reorder, string, string])[] = [["front", "Traer al frente", "⇧⌘]"], ["forward", "Subir una capa", "⌘]"], ["backward", "Bajar una capa", "⌘["], ["back", "Mandar al fondo", "⇧⌘["]];

export function FreeToolbar({ els, colors, assets, actions }: { els: readonly FreeElement[]; colors: readonly SwatchOption[]; assets: readonly CanvasAsset[]; actions: ToolbarActions }) {
  const first = els[0]!;
  const same = els.every((el) => el.type === first.type) ? first : null;
  const locked = els.some((el) => el.locked);
  const sameOrder = els.map(({ id }) => id).join();

  /** Cambia un campo en todos los elegidos de ese tipo. `live`: se está arrastrando o eligiendo de a poco. */
  function setter<T extends FreeElement>(type: T["type"]) {
    return <K extends keyof T>(field: K, value: T[K], live = false) =>
      actions.update((el) => (el.type === type ? ({ ...el, [field]: value } as FreeElement) : el), live ? `${String(field)}:${sameOrder}` : undefined);
  }

  if (locked) {
    return (
      <Bar label="Bloqueado">
        <button type="button" onClick={() => actions.lock(false)} className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-callout press-none hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
          <LockOpen className="size-4" strokeWidth={1.75} aria-hidden />
          Desbloquear
        </button>
      </Bar>
    );
  }

  return (
    <Bar label="Barra de lo elegido">
      {same?.type === "text" ? <TextTools el={same} set={setter<FreeText>("text")} colors={colors} /> : null}
      {same?.type === "image" ? <ImageTools el={same} set={setter<FreeImage>("image")} assets={assets} asBackground={actions.asBackground} /> : null}
      {same?.type === "shape" ? <ShapeTools el={same} set={setter<FreeShape>("shape")} colors={colors} /> : null}
      {same?.type === "line" ? <LineTools el={same} set={setter<FreeLine>("line")} colors={colors} /> : null}
      {same?.type === "paper" ? <PaperTools el={same} set={setter<FreePaper>("paper")} colors={colors} /> : null}
      {same ? <Divider /> : <span className="px-2.5 text-callout text-muted-foreground">{els.length} elementos</span>}
      <ToolPopover label="Transparencia" icon={<Droplet strokeWidth={1.75} aria-hidden />}>
        <SliderProp
          label="Opacidad"
          unit="%"
          min={5}
          max={100}
          step={5}
          value={Math.round(first.opacity * 100)}
          onChange={(v) => actions.update((el) => ({ ...el, opacity: v / 100 }), `opacity:${sameOrder}`)}
        />
      </ToolPopover>
      <ToolPopover label="Ubicación y capas" icon={<Layers strokeWidth={1.75} aria-hidden />} className="w-64 p-2">
        <div role="group" aria-label={els.length > 1 ? "Alinear entre sí" : "Alinear con la hoja"} className="grid grid-cols-3 gap-1">
          {PLACES.map(([to, label, Icon]) => (
            <button key={to} type="button" onClick={() => actions.align(to)} className="flex h-14 flex-col items-center justify-center gap-1 rounded-xl text-footnote press-none transition-colors duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
              <Icon className="size-[1.125rem]" strokeWidth={1.75} aria-hidden />
              {label}
            </button>
          ))}
        </div>
        <span aria-hidden className="mx-2 my-1.5 block h-px bg-border" />
        {ORDERS.map(([to, label, keys]) => (
          <button key={to} type="button" onClick={() => actions.order(to)} className="flex h-9 w-full items-center justify-between rounded-xl px-3 text-callout press-none transition-colors duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring">
            {label}
            <kbd aria-hidden className="font-sans text-footnote text-tertiary">{keys}</kbd>
          </button>
        ))}
      </ToolPopover>
      {actions.group ? <ToolButton label="Agrupar" shortcut="Meta+G" onClick={actions.group}><Group strokeWidth={1.75} aria-hidden /></ToolButton> : null}
      {actions.ungroup ? <ToolButton label="Desagrupar" shortcut="Meta+Shift+G" onClick={actions.ungroup}><Ungroup strokeWidth={1.75} aria-hidden /></ToolButton> : null}
      <ToolButton label="Bloquear" onClick={() => actions.lock(true)}><Lock strokeWidth={1.75} aria-hidden /></ToolButton>
      <ToolButton label="Duplicar" shortcut="Meta+D" onClick={actions.duplicate}><Copy strokeWidth={1.75} aria-hidden /></ToolButton>
      <ToolButton label="Eliminar" shortcut="Delete" destructive onClick={actions.remove}><Trash2 strokeWidth={1.75} aria-hidden /></ToolButton>
    </Bar>
  );
}

function Bar({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      // Tocar un botón no le saca el foco a lo elegido: siguen andando los atajos.
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (e.currentTarget.contains(target) && target.tagName !== "INPUT") e.preventDefault();
      }}
      className="flex items-center gap-0.5 p-1"
    >
      {children}
    </div>
  );
}

type Set<T> = <K extends keyof T>(field: K, value: T[K], live?: boolean) => void;

function TextTools({ el, set, colors }: { el: FreeText; set: Set<FreeText>; colors: readonly SwatchOption[] }) {
  const Align = ALIGN.find(([v]) => v === el.align)![2];
  const ListIcon = el.list === "number" ? ListOrdered : List;
  const next = ALIGN[(ALIGN.findIndex(([v]) => v === el.align) + 1) % ALIGN.length]!;
  return (
    <>
      <ToolPopover
        label={`Letra: ${FREE_FONTS[el.font].label}`}
        className="max-h-[22rem] w-60 overflow-y-auto p-1.5"
        icon={<span className="flex w-24 items-center justify-between gap-1 truncate text-callout" style={{ fontFamily: freeFontCss(el.font) }}><span className="truncate">{FREE_FONTS[el.font].label}</span><ChevronDown className="!size-3.5 shrink-0 text-tertiary" strokeWidth={2} aria-hidden /></span>}
        wide
      >
        <div role="group" aria-label="Letra">
          {FREE_FONT_LIST.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === el.font}
              onClick={() => set("font", id)}
              className={cn("flex h-11 w-full items-center rounded-xl px-3 text-left text-[1.125rem] press-none transition-colors duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring", id === el.font && "bg-foreground/[0.07]")}
              style={{ fontFamily: freeFontCss(id), fontWeight: freeFontWeight(id, el.bold) }}
            >
              {label}
            </button>
          ))}
        </div>
      </ToolPopover>
      <Stepper label="Tamaño" value={Math.round(el.size * 10) / 10} min={FREE_LIMITS.fontMin} max={FREE_LIMITS.fontMax} onChange={(v) => set("size", v, true)} />
      <ToolPopover label="Color" icon={<Dot color={el.color} />}>
        <ColorPick label="Color del texto" value={el.color} colors={colors} onChange={(v, custom) => v && set("color", v, custom)} />
      </ToolPopover>
      <ToolButton label="Negrita" shortcut="Meta+B" pressed={el.bold} disabled={FREE_FONTS[el.font].bold === null} onClick={() => set("bold", !el.bold)}><Bold strokeWidth={2} aria-hidden /></ToolButton>
      <ToolButton label="Subrayado" shortcut="Meta+U" pressed={el.underline} onClick={() => set("underline", !el.underline)}><Underline strokeWidth={1.75} aria-hidden /></ToolButton>
      <ToolButton label={`Alineado: ${ALIGN.find(([v]) => v === el.align)![1].toLowerCase()}`} onClick={() => set("align", next[0])}><Align strokeWidth={1.75} aria-hidden /></ToolButton>
      <ToolPopover label="Lista" icon={<ListIcon strokeWidth={1.75} aria-hidden />} className="w-48 p-1.5">
        {LISTS.map(([v, label, Icon]) => (
          <button key={v} type="button" aria-pressed={v === el.list} onClick={() => set("list", v)} className={cn("flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-callout press-none transition-colors duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", v === el.list && "bg-foreground/[0.07]")}>
            <Icon className="size-4" strokeWidth={1.75} aria-hidden />
            {label}
          </button>
        ))}
      </ToolPopover>
      <ToolPopover label="Espacio entre renglones y letras" icon={<UnfoldVertical strokeWidth={1.75} aria-hidden />} className="space-y-4">
        <SliderProp label="Entre renglones" unit="" min={0.7} max={3} step={0.05} value={Math.round(el.lineHeight * 100) / 100} onChange={(v) => set("lineHeight", v, true)} />
        <SliderProp label="Entre letras" min={-5} max={20} step={0.1} value={Math.round(el.letterSpacing * 10) / 10} onChange={(v) => set("letterSpacing", v, true)} />
      </ToolPopover>
    </>
  );
}

function ImageTools({ el, set, assets, asBackground }: { el: FreeImage; set: Set<FreeImage>; assets: readonly CanvasAsset[]; asBackground: (() => void) | null }) {
  return (
    <>
      <ToolPopover label="Cambiar la imagen" text="Cambiar" className="max-h-80 w-72 overflow-y-auto">
        <div className="grid grid-cols-3 gap-2">
          {assets.map((asset) => (
            <button key={asset.id} type="button" aria-label={`Usar la imagen de ${asset.width} × ${asset.height} px`} aria-pressed={asset.id === el.assetId} onClick={() => set("assetId", asset.id)} className={cn("grid aspect-square place-items-center overflow-hidden rounded-xl bg-foreground/[0.05] p-1 press-none hover:bg-foreground/[0.1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring", asset.id === el.assetId && "ring-2 ring-foreground")}>
              {/* eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel */}
              <img src={panelAssetSrc(asset.id)} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
            </button>
          ))}
        </div>
      </ToolPopover>
      <ToolPopover label="Puntas" icon={<Shapes strokeWidth={1.75} aria-hidden />}>
        <SliderProp label="Puntas redondeadas" min={0} max={Math.round(Math.min(el.w, el.h, 800) / 2)} value={Math.round(Math.min(el.radius, el.w / 2, el.h / 2))} onChange={(v) => set("radius", v, true)} />
      </ToolPopover>
      <ToolButton label="Dar vuelta" pressed={el.flip} onClick={() => set("flip", !el.flip)}><FlipHorizontal2 strokeWidth={1.75} aria-hidden /></ToolButton>
      {asBackground ? <ToolButton label="Usar de fondo de la hoja" onClick={asBackground}><ImageIcon strokeWidth={1.75} aria-hidden /></ToolButton> : null}
    </>
  );
}

function ShapeTools({ el, set, colors }: { el: FreeShape; set: Set<FreeShape>; colors: readonly SwatchOption[] }) {
  return (
    <>
      <ToolPopover label="Relleno" icon={<Dot color={el.fill} />}>
        <ColorPick label="Relleno" value={el.fill} colors={colors} allowNone onChange={(v, custom) => set("fill", v, custom)} />
      </ToolPopover>
      <ToolPopover label="Borde" icon={<span aria-hidden className="size-5 rounded-full border-[3px]" style={{ borderColor: el.stroke ?? "hsl(var(--border))" }} />} className="space-y-4">
        <ColorPick label="Borde" value={el.stroke} colors={colors} allowNone onChange={(v, custom) => set("stroke", v, custom)} />
        {el.stroke ? <SliderProp label="Grosor" min={0.5} max={40} step={0.5} value={el.strokeWidth} onChange={(v) => set("strokeWidth", v, true)} /> : null}
      </ToolPopover>
      {el.shape === "rect" ? (
        <ToolPopover label="Puntas" icon={<Shapes strokeWidth={1.75} aria-hidden />}>
          <SliderProp label="Puntas redondeadas" min={0} max={Math.round(Math.min(el.w, el.h, 800) / 2)} value={Math.round(Math.min(el.radius, el.w / 2, el.h / 2))} onChange={(v) => set("radius", v, true)} />
        </ToolPopover>
      ) : null}
    </>
  );
}

function LineTools({ el, set, colors }: { el: FreeLine; set: Set<FreeLine>; colors: readonly SwatchOption[] }) {
  return (
    <>
      <ToolPopover label="Color" icon={<Dot color={el.color} />}>
        <ColorPick label="Color de la línea" value={el.color} colors={colors} onChange={(v, custom) => v && set("color", v, custom)} />
      </ToolPopover>
      <Stepper label="Grosor" value={el.h} min={0.25} max={40} step={0.5} onChange={(v) => set("h", v, true)} />
      {([["solid", "Continua"], ["dashed", "Cortada"], ["dotted", "Punteada"]] as const).map(([v, label]) => (
        <ToolButton key={v} label={label} pressed={el.dash === v} onClick={() => set("dash", v)}>
          <span aria-hidden className="w-5 border-t-2 border-current" style={{ borderTopStyle: v }} />
        </ToolButton>
      ))}
    </>
  );
}

function PaperTools({ el, set, colors }: { el: FreePaper; set: Set<FreePaper>; colors: readonly SwatchOption[] }) {
  const ruled = el.paper === "lined" || el.paper === "grid" || el.paper === "dots";
  return (
    <>
      <span className="hidden px-2 text-callout text-muted-foreground xl:block">{PAPER_LABEL[el.paper]}</span>
      <ToolPopover label="Color" icon={<Dot color={el.color} />}>
        <ColorPick label="Color del papel" value={el.color} colors={colors} onChange={(v, custom) => v && set("color", v, custom)} />
      </ToolPopover>
      {ruled || el.paper === "note" ? (
        <ToolPopover label="Renglones" text={el.paper === "note" ? "Marco" : "Renglones"} className="space-y-4">
          <ColorPick label={el.paper === "note" ? "Color del marco" : "Color de los renglones"} value={el.lineColor} colors={[{ value: "#C9BFE0", label: "Lila", css: "#C9BFE0" }, { value: "#B9D3E8", label: "Celeste", css: "#B9D3E8" }, { value: "#7FB3A2", label: "Verde agua", css: "#7FB3A2" }, ...colors].filter((c, i, all) => all.findIndex((x) => x.value === c.value) === i)} onChange={(v, custom) => v && set("lineColor", v, custom)} />
          {ruled ? <SliderProp label="Separación" min={8} max={60} step={0.5} value={el.gap} onChange={(v) => set("gap", v, true)} /> : null}
          {el.paper === "lined" ? <SwitchProp label="Margen" checked={el.marginColor !== null} onChange={(v) => set("marginColor", v ? "#C77FC4" : null)} /> : null}
        </ToolPopover>
      ) : null}
      {el.paper !== "tape" ? (
        <ToolPopover label="Sombra" text="Sombra">
          <SwitchProp label="Con sombra" checked={el.shadow} onChange={(v) => set("shadow", v)} />
        </ToolPopover>
      ) : null}
    </>
  );
}
