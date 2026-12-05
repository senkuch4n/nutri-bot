"use client";

// HU-032a-2 (SDD 8.3, frame 9:3141): sin bloque seleccionado, propiedades del documento: hoja y
// márgenes, acento (de Ajustes o propio, D8), tipografías de títulos y de texto (Q5), tamaño base,
// cabecera (repetir, fondo, línea de acento) y pie (línea).
import type { DesignColor, DesignFontId, DocumentDesignV1 } from "@nutri-bot/core/document-design";
import type { DocumentPatch } from "@/lib/document-design/editor-state";
import { ColorProp, NumberProp, PropSection, SegmentProp, SelectProp, SwitchProp } from "./property-controls";

const FONTS: readonly (readonly [DesignFontId, string])[] = [
  ["inter", "Inter"],
  ["lora", "Lora"],
  ["nunito", "Nunito"],
  ["merriweather", "Merriweather"],
];

export function DocumentProperties({
  doc,
  accent,
  settingsAccent,
  onChange,
}: {
  doc: DocumentDesignV1;
  /** Acento vigente (resuelto). */
  accent: string;
  /** Acento de Ajustes (para pasar a "Propio" desde ese color). */
  settingsAccent: string;
  onChange: (patch: DocumentPatch, coalesceKey?: string) => void;
}) {
  const m = doc.page.marginsPt;
  const margin = (side: keyof typeof m, label: string) => (
    <NumberProp
      label={label}
      value={m[side]}
      min={18}
      max={96}
      integer
      onChange={(v) => onChange({ page: { marginsPt: { [side]: v } } }, `margin:${side}`)}
    />
  );
  return (
    <>
      <PropSection title="Hoja">
        <p className="text-callout">A4 vertical</p>
        <div className="grid grid-cols-2 gap-3">
          {margin("top", "Margen arriba")}
          {margin("bottom", "Margen abajo")}
          {margin("left", "Margen izquierdo")}
          {margin("right", "Margen derecho")}
        </div>
      </PropSection>
      <PropSection title="Estilo">
        <SegmentProp
          label="Color de acento"
          value={doc.theme.accent === "settings" ? "settings" : "custom"}
          onChange={(v) => onChange({ theme: { accent: v === "settings" ? "settings" : (settingsAccent.toUpperCase() as `#${string}`) } })}
          options={[
            { value: "settings", label: "El de Ajustes" },
            { value: "custom", label: "Propio" },
          ]}
        />
        {doc.theme.accent !== "settings" ? (
          <label className="flex items-center gap-2 text-subheadline font-medium">
            <input
              type="color"
              value={doc.theme.accent.toLowerCase()}
              onChange={(e) => onChange({ theme: { accent: e.target.value.toUpperCase() as `#${string}` } }, "accent")}
              className="h-8 w-10 cursor-pointer rounded-md border border-input bg-background p-0.5"
            />
            Acento propio
          </label>
        ) : (
          <p className="flex items-center gap-2 text-footnote text-muted-foreground">
            <span aria-hidden className="size-4 rounded-full ring-1 ring-black/15" style={{ background: accent }} />
            Se toma de Ajustes › PDF.
          </p>
        )}
        <SelectProp label="Tipografía de los títulos" value={doc.theme.fonts.heading} options={FONTS} onChange={(v) => onChange({ theme: { fonts: { heading: v } } })} />
        <SelectProp label="Tipografía del texto" value={doc.theme.fonts.body} options={FONTS} onChange={(v) => onChange({ theme: { fonts: { body: v } } })} />
        <NumberProp label="Tamaño base del texto" value={doc.theme.baseSizePt} min={8} max={12} step={0.5} onChange={(v) => onChange({ theme: { baseSizePt: v } }, "baseSize")} />
      </PropSection>
      <PropSection title="Cabecera">
        <SegmentProp
          label="Mostrar en"
          value={doc.header.repeat}
          onChange={(v) => onChange({ header: { repeat: v } })}
          options={[
            { value: "everyPage", label: "Todas las páginas" },
            { value: "firstPage", label: "Solo la primera" },
          ]}
        />
        <ColorProp
          label="Fondo"
          value={doc.header.background === "none" ? null : doc.header.background}
          accent={accent}
          allowNone
          onChange={(v) => onChange({ header: { background: (v ?? "none") as DesignColor | "none" } })}
        />
        <SwitchProp label="Línea de acento" checked={doc.header.accentRule} onChange={(v) => onChange({ header: { accentRule: v } })} />
      </PropSection>
      <PropSection title="Pie">
        <SwitchProp label="Línea arriba del pie" checked={doc.footer.topRule} onChange={(v) => onChange({ footer: { topRule: v } })} />
      </PropSection>
    </>
  );
}
