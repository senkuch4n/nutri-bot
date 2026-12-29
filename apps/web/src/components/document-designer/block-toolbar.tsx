"use client";

// Barra del bloque elegido, arriba de la hoja: lo que se le puede cambiar, a un toque, y mover, duplicar o eliminar.
// Siempre en el mismo lugar, así nunca tapa lo que se está editando. Los rangos son los del contrato v1.
import { useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Baseline, Copy, PaintBucket, PencilLine, Trash2, UnfoldVertical } from "lucide-react";
import {
  DESIGN_BLOCK_CATALOG,
  DOCUMENT_DESIGN_LIMITS,
  type DesignAlign,
  type DesignBlock,
  type DesignColor,
  type DesignWeight,
  type IfMissing,
} from "@nutri-bot/core/document-design";
import { Textarea } from "@/components/ui";
import type { CanvasContext } from "./canvas-blocks";
import { MealsLooks, MenuPick, type SheetMenu } from "./meals-tools";
import { AccentSwatches, DesignColorSwatches, SliderProp, Stepper, SwitchProp, ToolButton, ToolPick, ToolPopover, swatchCss } from "./property-controls";

export type BlockPatchHandler = (patch: Partial<DesignBlock>, coalesceKey?: string) => void;
export type BlockActions = {
  onMoveUp: (() => void) | null;
  onMoveDown: (() => void) | null;
  onDuplicate: (() => void) | null;
  onRemove: () => void;
};

const L = DOCUMENT_DESIGN_LIMITS;
const WEIGHTS = [["regular", "Normal"], ["medium", "Media"], ["bold", "Negrita"]] as const satisfies readonly (readonly [DesignWeight, string])[];

export function blockLabel(type: DesignBlock["type"]): string {
  return DESIGN_BLOCK_CATALOG.find((e) => e.type === type)?.label ?? type;
}

/** De dónde sale lo que el bloque muestra y no se escribe acá. */
const SOURCE: Partial<Record<DesignBlock["type"], string>> = {
  logo: "Sale de Ajustes › PDF",
  professional: "Sale de Ajustes",
  footerText: "Sale de Ajustes › PDF",
  signature: "Sale de Ajustes",
  planHeading: "Sale del plan y de Ajustes",
  patientData: "Sale de la ficha y del plan",
  planTitle: "Es el título de cada plan",
  meals: "Cada plan trae las suyas",
  planSections: "Salen de cada plan",
};

const Line = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-foreground/10" />;

const ALIGNS = [["left", "Izquierda", AlignLeft], ["center", "Centro", AlignCenter], ["right", "Derecha", AlignRight]] as const;
function Align({ value, onChange }: { value: DesignAlign; onChange: (v: DesignAlign) => void }) {
  return (
    <div role="group" aria-label="Alineación" className="flex">
      {ALIGNS.map(([v, label, Icon]) => (
        <ToolButton key={v} label={label} pressed={v === value} onClick={() => onChange(v)}>
          <Icon strokeWidth={1.75} aria-hidden />
        </ToolButton>
      ))}
    </div>
  );
}

function Color({ label, value, accent, allowNone, fill, onChange }: { label: string; value: DesignColor | null; accent: string; allowNone?: boolean; fill?: boolean; onChange: (v: DesignColor | null) => void }) {
  const Icon = fill ? PaintBucket : Baseline;
  const css = swatchCss(value, accent);
  return (
    <ToolPopover
      label={label}
      className="w-[15.5rem]"
      icon={
        <span className="flex flex-col items-center gap-0.5">
          <Icon className="!size-4" strokeWidth={1.75} aria-hidden />
          <span aria-hidden className="h-1 w-4 rounded-full ring-1 ring-inset ring-black/15" style={{ background: css ?? "transparent" }} />
        </span>
      }
    >
      <DesignColorSwatches label={label} value={value} accent={accent} allowNone={allowNone} onChange={onChange} />
    </ToolPopover>
  );
}

export function BlockToolbar({ block, ctx, onChange, onEditText, actions, row, menu, looks, settingsAccent, onAccent }: {
  block: DesignBlock;
  ctx: CanvasContext;
  onChange: BlockPatchHandler;
  /** Empezar a escribir en la hoja (`null` si el bloque no tiene un texto propio). */
  onEditText: (() => void) | null;
  actions: BlockActions;
  /** Cabecera y pie: los bloques van uno al lado del otro. */
  row: boolean;
  /** Con qué menú se ve la hoja. */
  menu: SheetMenu;
  /** El panel «Diseño» de las comidas, que también se abre al agregarlas. */
  looks: { open: boolean; onOpenChange: (open: boolean) => void };
  settingsAccent: string;
  onAccent: (accent: "settings" | `#${string}`, custom?: boolean) => void;
}) {
  const { accent } = ctx;
  // Clave por bloque y propiedad: mover un control es una sola entrada para deshacer.
  const set = (key: string, value: unknown) => onChange({ [key]: value } as Partial<DesignBlock>, `${block.id}:${key}`);
  const size = (value: number, min: number, max: number) => <Stepper label="Tamaño" value={value} min={min} max={max} onChange={(v) => set("sizePt", v)} />;
  const weight = (value: DesignWeight) => <ToolPick label="Peso" value={value} options={WEIGHTS} onChange={(v) => set("weight", v)} />;
  const color = (value: DesignColor) => <Color label="Color" value={value} accent={accent} onChange={(v) => v && set("color", v)} />;
  const align = (value: DesignAlign) => <Align value={value} onChange={(v) => set("align", v)} />;
  const missing = (value: IfMissing) => (
    <SwitchProp label="Avisar si falta el dato" checked={value === "showUnavailable"} onChange={(v) => set("ifMissing", v ? "showUnavailable" : "hide")} />
  );
  // En la cabecera y el pie el espacio de arriba no corre.
  const spacing = "marginTopPt" in block && !row ? <SliderProp label="Espacio arriba" value={block.marginTopPt} min={0} max={48} onChange={(v) => set("marginTopPt", v)} /> : null;
  const space = spacing ? (
    <ToolPopover label="Espacio" icon={<UnfoldVertical strokeWidth={1.75} aria-hidden />}>
      {spacing}
    </ToolPopover>
  ) : null;

  let controls: ReactNode;
  switch (block.type) {
    case "text":
      controls = (
        <>
          {size(block.sizePt, 6, 36)}
          {weight(block.weight)}
          {color(block.color)}
          <Color label="Fondo" value={block.background} accent={accent} allowNone fill onChange={(v) => set("background", v)} />
          {align(block.align)}
          <ToolPopover label="Espacio y borde" icon={<UnfoldVertical strokeWidth={1.75} aria-hidden />}>
            <div className="space-y-4">
              {spacing}
              <SliderProp label="Aire adentro" value={block.paddingPt} min={0} max={24} onChange={(v) => set("paddingPt", v)} />
              <SliderProp label="Borde" value={block.borderWidthPt} min={0} max={4} step={0.5} onChange={(v) => set("borderWidthPt", v)} />
              {block.borderWidthPt > 0 ? (
                <DesignColorSwatches label="Color del borde" value={block.borderColor} accent={accent} onChange={(v) => v && set("borderColor", v)} />
              ) : null}
            </div>
          </ToolPopover>
        </>
      );
      break;
    case "planTitle":
      controls = <><MenuPick menu={menu} />{size(block.sizePt, 10, 36)}{weight(block.weight)}{color(block.color)}{align(block.align)}{space}</>;
      break;
    case "planHeading":
      controls = (
        <>
          <MenuPick menu={menu} />
          <ToolPopover label="Qué mostrar" text="Mostrar">
            <SwitchProp label="Logo" checked={block.showLogo} onChange={(v) => set("showLogo", v)} />
            <SwitchProp label="Fecha" checked={block.showDate} onChange={(v) => set("showDate", v)} />
          </ToolPopover>
          {space}
        </>
      );
      break;
    case "patientData":
      controls = (
        <>
          <ToolPopover label="Qué mostrar" text="Mostrar">
            <SwitchProp label="Edad, peso, altura y próximo control" checked={block.showPatient} onChange={(v) => set("showPatient", v)} />
            <SwitchProp label="Energía y macros" checked={block.showMacros} onChange={(v) => set("showMacros", v)} />
          </ToolPopover>
          {space}
        </>
      );
      break;
    case "patientName":
      controls = <>{size(block.sizePt, 7, 24)}{color(block.color)}{align(block.align)}{space}</>;
      break;
    case "issueDate":
      controls = (
        <>
          <ToolPick label="Formato" value={block.format} options={[["short", "27/11/2026"], ["long", "27 de noviembre"]]} onChange={(v) => set("format", v)} />
          {size(block.sizePt, 7, 24)}{color(block.color)}{align(block.align)}{space}
        </>
      );
      break;
    case "professional":
      controls = (
        <>
          <ToolPopover label="Qué mostrar" text="Mostrar">
            <SwitchProp label="Título" checked={block.showTitle} onChange={(v) => set("showTitle", v)} />
            <SwitchProp label="Matrícula" checked={block.showLicense} onChange={(v) => set("showLicense", v)} />
            <SwitchProp label="Todo en una línea" checked={block.layout === "inline"} onChange={(v) => set("layout", v ? "inline" : "stacked")} />
            {missing(block.ifMissing)}
          </ToolPopover>
          {size(block.sizePt, 7, 24)}{weight(block.weight)}{color(block.color)}{align(block.align)}
        </>
      );
      break;
    case "footerText":
      controls = <>{size(block.sizePt, 6, 12)}{color(block.color)}{align(block.align)}</>;
      break;
    case "pageNumber":
      controls = (
        <>
          <ToolPick label="Formato" value={block.format} options={[["short", "1 / 3"], ["long", "Página 1 de 3"], ["of", "1 de 3"]]} onChange={(v) => set("format", v)} />
          {size(block.sizePt, 6, 12)}{color(block.color)}{align(block.align)}
        </>
      );
      break;
    case "meals":
      controls = (
        <>
          <ToolPopover label="Diseño de las comidas" text="Diseño" className="w-[26.5rem] p-4" {...looks}>
            <MealsLooks ctx={ctx} block={block} onPick={(layout) => onChange({ layout })} />
            <div className="mt-4">
              <p className="mb-2 text-callout">Color del diseño</p>
              <AccentSwatches value={ctx.design.theme.accent} accent={accent} settingsAccent={settingsAccent} onChange={onAccent} />
            </div>
          </ToolPopover>
          <MenuPick menu={menu} />
          <ToolPopover label="Qué mostrar" text="Mostrar">
            <SwitchProp label="Cantidades" checked={block.showQuantities} onChange={(v) => set("showQuantities", v)} />
            <SwitchProp label="Notas de los alimentos" checked={block.showNotes} onChange={(v) => set("showNotes", v)} />
            <SwitchProp label="Totales de macros" checked={block.showTotals} onChange={(v) => set("showTotals", v)} />
            <SwitchProp label="Días en color" checked={block.dayTitleStyle === "accent"} onChange={(v) => set("dayTitleStyle", v ? "accent" : "plain")} />
          </ToolPopover>
          {(block.layout ?? "list") === "list" ? (
            <ToolPick label="Título de cada comida" value={block.mealTitleStyle} options={[["bar", "Con barra"], ["underline", "Subrayado"], ["plain", "Simple"]]} onChange={(v) => set("mealTitleStyle", v)} />
          ) : null}
          {space}
        </>
      );
      break;
    case "planSections":
      controls = (
        <>
          <MenuPick menu={menu} />
          <ToolPopover label="Qué textos mostrar" text={block.mode === "all" ? "Todos" : "Elegidos"}>
            <SwitchProp label="Mostrar todos" checked={block.mode === "all"} onChange={(v) => set("mode", v ? "all" : "selected")} />
            {block.mode === "selected" ? <Titles titles={block.titles} onChange={(titles) => set("titles", titles)} /> : null}
            {missing(block.ifMissing)}
          </ToolPopover>
          <ToolPick label="Estilo de los títulos" value={block.titleStyle} options={[["plain", "Simple"], ["bar", "Con barra"], ["accent", "En color"], ["rule", "Con línea"]]} onChange={(v) => set("titleStyle", v)} />
          {space}
        </>
      );
      break;
    case "planNotes":
      controls = (
        <ToolPopover label="Opciones" text="Opciones">
          <div className="space-y-3">
            {spacing}
            <SwitchProp label="Título con línea" checked={block.titleStyle === "rule"} onChange={(v) => set("titleStyle", v ? "rule" : "plain")} />
            {missing(block.ifMissing)}
          </div>
        </ToolPopover>
      );
      break;
    case "signature":
      controls = (
        <>
          <ToolPopover label="Qué mostrar" text="Mostrar">
            <SwitchProp label="Matrícula" checked={block.showLicense} onChange={(v) => set("showLicense", v)} />
            {missing(block.ifMissing)}
          </ToolPopover>
          {align(block.align)}
        </>
      );
      break;
    case "logo":
      controls = <><Stepper label="Alto" value={block.heightPt} min={16} max={96} step={4} onChange={(v) => set("heightPt", v)} />{align(block.align)}</>;
      break;
    case "image":
      controls = <><Stepper label="Ancho" unit="%" value={block.widthPct} min={10} max={100} step={5} integer onChange={(v) => set("widthPct", v)} />{align(block.align)}{space}</>;
      break;
    case "divider":
      controls = (
        <>
          <Stepper label="Grosor" value={block.thicknessPt} min={0.5} max={4} step={0.5} onChange={(v) => set("thicknessPt", v)} />
          {color(block.color)}
          <ToolPopover label="Espacio" icon={<UnfoldVertical strokeWidth={1.75} aria-hidden />}>
            <SliderProp label="Espacio arriba y abajo" value={block.marginVerticalPt} min={0} max={48} onChange={(v) => set("marginVerticalPt", v)} />
          </ToolPopover>
        </>
      );
      break;
    case "spacer":
      controls = <Stepper label="Alto" value={block.heightPt} min={4} max={120} step={4} onChange={(v) => set("heightPt", v)} />;
      break;
  }

  const [Before, After] = row ? [ArrowLeft, ArrowRight] : [ArrowUp, ArrowDown];
  const source = SOURCE[block.type];
  return (
    <div
      role="toolbar"
      aria-label={`Barra de ${blockLabel(block.type)}`}
      // Tocar un botón no le saca el foco al bloque (ni al texto que se está escribiendo): siguen andando los atajos.
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (e.currentTarget.contains(target) && target.tagName !== "INPUT") e.preventDefault();
      }}
      className="flex items-center gap-0.5 p-1"
    >
      <div className="hidden min-w-0 px-2.5 leading-tight xl:block">
        <p className="whitespace-nowrap text-callout font-semibold">{blockLabel(block.type)}</p>
        {source ? <p className="whitespace-nowrap text-caption text-muted-foreground">{source}</p> : null}
      </div>
      {onEditText ? (
        <ToolButton label={block.type === "text" ? "Escribir" : block.type === "planNotes" || block.type === "patientData" ? "Cambiar el título" : "Cambiar la etiqueta"} onClick={onEditText}>
          <PencilLine strokeWidth={1.75} aria-hidden />
        </ToolButton>
      ) : null}
      {controls}
      <Line />
      <ToolButton label={row ? "Mover a la izquierda" : "Mover arriba"} shortcut="Alt+ArrowUp" disabled={!actions.onMoveUp} onClick={() => actions.onMoveUp?.()}>
        <Before strokeWidth={1.75} aria-hidden />
      </ToolButton>
      <ToolButton label={row ? "Mover a la derecha" : "Mover abajo"} shortcut="Alt+ArrowDown" disabled={!actions.onMoveDown} onClick={() => actions.onMoveDown?.()}>
        <After strokeWidth={1.75} aria-hidden />
      </ToolButton>
      <ToolButton label="Duplicar" shortcut="Meta+D Control+D" disabled={!actions.onDuplicate} onClick={() => actions.onDuplicate?.()}>
        <Copy strokeWidth={1.75} aria-hidden />
      </ToolButton>
      <ToolButton label="Eliminar" shortcut="Delete" destructive onClick={actions.onRemove}>
        <Trash2 strokeWidth={1.75} aria-hidden />
      </ToolButton>
    </div>
  );
}

/** Títulos elegidos, uno por línea. El texto se edita libre (local) y se aplica ya limpio. */
function Titles({ titles, onChange }: { titles: string[]; onChange: (titles: string[]) => void }) {
  const [text, setText] = useState(titles.join("\n"));
  return (
    <label className="block pb-2">
      <span className="mb-1.5 block text-footnote text-muted-foreground">Un título por línea, hasta {L.maxSelectedSections}</span>
      <Textarea
        value={text}
        rows={4}
        maxLength={L.maxSelectedSections * (L.sectionTitleMax + 1)}
        placeholder="Recomendaciones"
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value.split("\n").map((t) => t.trim().slice(0, L.sectionTitleMax)).filter(Boolean).slice(0, L.maxSelectedSections));
        }}
      />
    </label>
  );
}
