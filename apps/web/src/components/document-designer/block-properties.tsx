"use client";

// HU-032a-2 (SDD 8.3, frames 9:2092 y 9:2619): propiedades del bloque seleccionado. Controles por tipo;
// los bloques que leen un dato que puede faltar tienen "Si no hay dato: Ocultar / Mostrar «No disponible»"
// (D16). Rangos = los del contrato v1 (sección 5.1).
import { useState } from "react";
import { DESIGN_BLOCK_CATALOG, DOCUMENT_DESIGN_LIMITS, type DesignBlock, type DesignWeight } from "@nutri-bot/core/document-design";
import { AlignProp, ColorProp, IfMissingProp, NumberProp, PropSection, SegmentProp, SelectProp, SwitchProp, TextProp } from "./property-controls";

export type BlockPatchHandler = (patch: Partial<DesignBlock>, coalesceKey?: string) => void;

const WEIGHTS = [
  { value: "regular", label: "Normal" },
  { value: "medium", label: "Media" },
  { value: "bold", label: "Negrita" },
] as const satisfies readonly { value: DesignWeight; label: string }[];

const L = DOCUMENT_DESIGN_LIMITS;

export function blockLabel(type: DesignBlock["type"]): string {
  return DESIGN_BLOCK_CATALOG.find((e) => e.type === type)?.label ?? type;
}

export function BlockProperties({ block, accent, onChange }: { block: DesignBlock; accent: string; onChange: BlockPatchHandler }) {
  // Clave de coalescencia por bloque y propiedad: tipear en un campo = una entrada de historial.
  const set = <K extends string>(key: K, value: unknown) => onChange({ [key]: value } as Partial<DesignBlock>, `${block.id}:${key}`);
  const marginTop = "marginTopPt" in block ? (
    <NumberProp label="Espacio arriba" value={block.marginTopPt} min={0} max={48} onChange={(v) => set("marginTopPt", v)} />
  ) : null;

  switch (block.type) {
    case "logo":
      return (
        <PropSection title="Logo del consultorio">
          <p className="text-footnote text-muted-foreground">El logo sale de Ajustes › PDF.</p>
          <NumberProp label="Alto" value={block.heightPt} min={16} max={96} onChange={(v) => set("heightPt", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
        </PropSection>
      );
    case "professional":
      return (
        <PropSection title="Datos de la profesional">
          <p className="text-footnote text-muted-foreground">Nombre, título y matrícula salen de Ajustes.</p>
          <SwitchProp label="Mostrar título" checked={block.showTitle} onChange={(v) => set("showTitle", v)} />
          <SwitchProp label="Mostrar matrícula" checked={block.showLicense} onChange={(v) => set("showLicense", v)} />
          <SegmentProp
            label="Disposición"
            value={block.layout}
            onChange={(v) => set("layout", v)}
            options={[
              { value: "inline", label: "En una línea" },
              { value: "stacked", label: "Apilado" },
            ]}
          />
          <NumberProp label="Tamaño" value={block.sizePt} min={7} max={24} step={0.5} onChange={(v) => set("sizePt", v)} />
          <SegmentProp label="Peso" value={block.weight} options={WEIGHTS} onChange={(v) => set("weight", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
          <IfMissingProp value={block.ifMissing} onChange={(v) => set("ifMissing", v)} />
        </PropSection>
      );
    case "footerText":
      return (
        <PropSection title="Texto del pie">
          <p className="text-footnote text-muted-foreground">El texto sale de Ajustes › PDF. Si no hay, va la fecha de emisión.</p>
          <NumberProp label="Tamaño" value={block.sizePt} min={6} max={12} step={0.5} onChange={(v) => set("sizePt", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
        </PropSection>
      );
    case "pageNumber":
      return (
        <PropSection title="Número de página">
          <SegmentProp
            label="Formato"
            value={block.format}
            onChange={(v) => set("format", v)}
            options={[
              { value: "short", label: "1 / 3" },
              { value: "long", label: "Página 1 de 3" },
            ]}
          />
          <NumberProp label="Tamaño" value={block.sizePt} min={6} max={12} step={0.5} onChange={(v) => set("sizePt", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
        </PropSection>
      );
    case "text":
      return (
        <PropSection title="Texto">
          <TextProp label="Contenido" value={block.text} maxLength={L.textMax} required multiline onChange={(v) => set("text", v)} hint="Texto simple; las direcciones web no se abren." />
          <NumberProp label="Tamaño" value={block.sizePt} min={6} max={36} step={0.5} onChange={(v) => set("sizePt", v)} />
          <SegmentProp label="Peso" value={block.weight} options={WEIGHTS} onChange={(v) => set("weight", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
          <ColorProp label="Fondo" value={block.background} accent={accent} allowNone onChange={(v) => set("background", v)} />
          <NumberProp label="Borde" value={block.borderWidthPt} min={0} max={4} step={0.5} onChange={(v) => set("borderWidthPt", v)} />
          {block.borderWidthPt > 0 ? (
            <ColorProp label="Color del borde" value={block.borderColor} accent={accent} onChange={(v) => v && set("borderColor", v)} />
          ) : null}
          <NumberProp label="Relleno" value={block.paddingPt} min={0} max={24} onChange={(v) => set("paddingPt", v)} />
          {marginTop}
        </PropSection>
      );
    case "planTitle":
      return (
        <PropSection title="Título del plan">
          <p className="text-footnote text-muted-foreground">Muestra el título de cada plan.</p>
          <NumberProp label="Tamaño" value={block.sizePt} min={10} max={36} step={0.5} onChange={(v) => set("sizePt", v)} />
          <SegmentProp label="Peso" value={block.weight} options={WEIGHTS} onChange={(v) => set("weight", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
          {marginTop}
        </PropSection>
      );
    case "patientName":
      return (
        <PropSection title="Datos de la paciente">
          <TextProp label="Etiqueta" value={block.label} maxLength={L.labelMax} onChange={(v) => set("label", v)} hint="Por ejemplo «Paciente:». Puede quedar vacía." />
          <NumberProp label="Tamaño" value={block.sizePt} min={7} max={24} step={0.5} onChange={(v) => set("sizePt", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
          {marginTop}
        </PropSection>
      );
    case "issueDate":
      return (
        <PropSection title="Fecha de emisión">
          <TextProp label="Etiqueta" value={block.label} maxLength={L.labelMax} onChange={(v) => set("label", v)} />
          <SegmentProp
            label="Formato"
            value={block.format}
            onChange={(v) => set("format", v)}
            options={[
              { value: "short", label: "27/11/2026" },
              { value: "long", label: "27 de noviembre" },
            ]}
          />
          <NumberProp label="Tamaño" value={block.sizePt} min={7} max={24} step={0.5} onChange={(v) => set("sizePt", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
          {marginTop}
        </PropSection>
      );
    case "meals":
      return (
        <PropSection title="Comidas del plan">
          <p className="text-footnote text-muted-foreground">Las comidas y cantidades salen de cada plan; el diseño solo cambia cómo se ven.</p>
          <SwitchProp label="Mostrar cantidades" checked={block.showQuantities} onChange={(v) => set("showQuantities", v)} />
          <SwitchProp label="Mostrar notas de los alimentos" checked={block.showNotes} onChange={(v) => set("showNotes", v)} />
          <SwitchProp label="Mostrar totales de macros" checked={block.showTotals} onChange={(v) => set("showTotals", v)} />
          <SelectProp
            label="Título de cada comida"
            value={block.mealTitleStyle}
            onChange={(v) => set("mealTitleStyle", v)}
            options={[
              ["bar", "Con barra de acento"],
              ["underline", "Subrayado"],
              ["plain", "Simple"],
            ]}
          />
          <SegmentProp
            label="Días de la semana"
            value={block.dayTitleStyle}
            onChange={(v) => set("dayTitleStyle", v)}
            options={[
              { value: "plain", label: "Simple" },
              { value: "accent", label: "Color de acento" },
            ]}
          />
          {marginTop}
        </PropSection>
      );
    case "planSections":
      return (
        <PropSection title="Textos del plan">
          <SegmentProp
            label="Cuáles"
            value={block.mode}
            onChange={(v) => set("mode", v)}
            options={[
              { value: "all", label: "Todos" },
              { value: "selected", label: "Elegidos" },
            ]}
          />
          {block.mode === "selected" ? (
            <TitlesProp key={block.id} titles={block.titles} onChange={(titles) => set("titles", titles)} />
          ) : null}
          <SelectProp
            label="Estilo de los títulos"
            value={block.titleStyle}
            onChange={(v) => set("titleStyle", v)}
            options={[
              ["plain", "Simple"],
              ["bar", "Con barra de acento"],
              ["accent", "Color de acento"],
            ]}
          />
          <IfMissingProp value={block.ifMissing} onChange={(v) => set("ifMissing", v)} />
          {marginTop}
        </PropSection>
      );
    case "planNotes":
      return (
        <PropSection title="Notas del plan">
          <TextProp label="Título" value={block.title} maxLength={L.labelMax} required onChange={(v) => set("title", v)} />
          <IfMissingProp value={block.ifMissing} onChange={(v) => set("ifMissing", v)} />
          {marginTop}
        </PropSection>
      );
    case "signature":
      return (
        <PropSection title="Firma">
          <p className="text-footnote text-muted-foreground">La imagen de la firma sale de Ajustes y solo aparece en el PDF.</p>
          <SwitchProp label="Mostrar matrícula" checked={block.showLicense} onChange={(v) => set("showLicense", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
          <IfMissingProp value={block.ifMissing} onChange={(v) => set("ifMissing", v)} />
        </PropSection>
      );
    case "image":
      return (
        <PropSection title="Imagen">
          <NumberProp label="Ancho" unit="% del ancho útil" value={block.widthPct} min={10} max={100} integer onChange={(v) => set("widthPct", v)} />
          <AlignProp value={block.align} onChange={(v) => set("align", v)} />
          {marginTop}
        </PropSection>
      );
    case "divider":
      return (
        <PropSection title="Separador">
          <NumberProp label="Grosor" value={block.thicknessPt} min={0.5} max={4} step={0.5} onChange={(v) => set("thicknessPt", v)} />
          <ColorProp label="Color" value={block.color} accent={accent} onChange={(v) => v && set("color", v)} />
          <NumberProp label="Espacio arriba y abajo" value={block.marginVerticalPt} min={0} max={48} onChange={(v) => set("marginVerticalPt", v)} />
        </PropSection>
      );
    case "spacer":
      return (
        <PropSection title="Espacio">
          <NumberProp label="Alto" value={block.heightPt} min={4} max={120} onChange={(v) => set("heightPt", v)} />
        </PropSection>
      );
  }
}

/** Títulos elegidos, uno por línea. El texto se edita libre (local) y se aplica ya limpio. */
function TitlesProp({ titles, onChange }: { titles: string[]; onChange: (titles: string[]) => void }) {
  const [text, setText] = useState(titles.join("\n"));
  return (
    <TextProp
      label="Títulos (uno por línea)"
      multiline
      maxLength={L.maxSelectedSections * (L.sectionTitleMax + 1)}
      value={text}
      hint={`Hasta ${L.maxSelectedSections}. Se comparan sin distinguir mayúsculas.`}
      onChange={(v) => {
        setText(v);
        onChange(
          v
            .split("\n")
            .map((t) => t.trim().slice(0, L.sectionTitleMax))
            .filter(Boolean)
            .slice(0, L.maxSelectedSections),
        );
      }}
    />
  );
}
