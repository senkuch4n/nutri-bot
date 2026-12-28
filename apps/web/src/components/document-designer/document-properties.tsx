"use client";

// Panel «Estilo»: lo que vale para todo el documento. Acento (el de Ajustes o propio, D8), tipografías de títulos y de
// texto (Q5), tamaño base, márgenes, cabecera (repetir, fondo, línea de acento) y pie (línea).
import type { ReactNode } from "react";
import { DESIGN_FONT_IDS, type DesignColor, type DesignFontId, type DocumentDesignV1 } from "@nutri-bot/core/document-design";
import { SegmentedControl } from "@/components/segmented-control";
import type { DocumentPatch } from "@/lib/document-design/editor-state";
import { cn } from "@/lib/utils";
import { DESIGN_FONT_FAMILY } from "./canvas-blocks";
import { AccentSwatches, DesignColorSwatches, SliderProp, Stepper, SwitchProp } from "./property-controls";

const FONT_NAME: Record<DesignFontId, string> = { inter: "Inter", lora: "Lora", nunito: "Nunito", merriweather: "Merriweather" };

/** Márgenes de un toque. Abajo es más chico porque el pie ya suma su lugar. */
const MARGINS = {
  narrow: { label: "Angostos", sides: { top: 28, right: 28, bottom: 24, left: 28 } },
  normal: { label: "Normales", sides: { top: 44, right: 44, bottom: 28, left: 44 } },
  wide: { label: "Amplios", sides: { top: 64, right: 64, bottom: 40, left: 64 } },
} as const;
type MarginPreset = keyof typeof MARGINS;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-headline">{title}</h2>
      {children}
    </section>
  );
}

/** Cada tipografía se elige viéndola. */
function FontPick({ label, value, weight, onChange }: { label: string; value: DesignFontId; weight: number; onChange: (v: DesignFontId) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-callout">{label}</p>
      <div role="group" aria-label={label} className="grid grid-cols-2 gap-1.5">
        {DESIGN_FONT_IDS.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === value}
            onClick={() => onChange(id)}
            className={cn(
              "h-11 rounded-xl text-[0.9375rem] press-none transition-[background-color,box-shadow] duration-hover hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
              id === value ? "bg-background shadow-[inset_0_0_0_1.5px_hsl(var(--foreground))]" : "bg-foreground/[0.04]",
            )}
            style={{ fontFamily: DESIGN_FONT_FAMILY[id], fontWeight: weight }}
          >
            {FONT_NAME[id]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DocumentProperties({ doc, accent, settingsAccent, onChange }: {
  doc: DocumentDesignV1;
  /** Acento vigente (resuelto). */
  accent: string;
  /** Acento de Ajustes. */
  settingsAccent: string;
  onChange: (patch: DocumentPatch, coalesceKey?: string) => void;
}) {
  const m = doc.page.marginsPt;
  const preset = (Object.keys(MARGINS) as MarginPreset[]).find((k) => (["top", "right", "bottom", "left"] as const).every((s) => MARGINS[k].sides[s] === m[s]));
  const margin = (side: keyof typeof m, label: string) => (
    <div>
      <p aria-hidden className="mb-1 text-footnote text-muted-foreground">
        {label}
      </p>
      <Stepper
        label={`Margen ${label.toLowerCase()}`}
        value={m[side]}
        min={18}
        max={96}
        step={2}
        integer
        className="flex w-full"
        onChange={(v) => onChange({ page: { marginsPt: { [side]: v } } }, `margin:${side}`)}
      />
    </div>
  );
  return (
    <div className="space-y-8 px-5 pb-10 pt-4">
      <Group title="Color">
        <AccentSwatches value={doc.theme.accent} accent={accent} settingsAccent={settingsAccent} onChange={(v, custom) => onChange({ theme: { accent: v } }, custom ? "accent" : undefined)} />
        <p className="text-footnote text-muted-foreground">
          {doc.theme.accent === "settings" ? "Es el de Ajustes: si lo cambiás allá, cambia acá." : "Es propio de este diseño. El primero es el de Ajustes."}
        </p>
      </Group>
      <Group title="Tipografía">
        <FontPick label="Títulos" value={doc.theme.fonts.heading} weight={600} onChange={(v) => onChange({ theme: { fonts: { heading: v } } })} />
        <FontPick label="Texto" value={doc.theme.fonts.body} weight={400} onChange={(v) => onChange({ theme: { fonts: { body: v } } })} />
        <SliderProp label="Tamaño del texto" value={doc.theme.baseSizePt} min={8} max={12} step={0.5} onChange={(v) => onChange({ theme: { baseSizePt: v } }, "baseSize")} />
      </Group>
      <Group title="Márgenes">
        <SegmentedControl
          aria-label="Márgenes"
          size="lg"
          fullWidth
          value={preset ?? ("" as MarginPreset)}
          onValueChange={(k) => onChange({ page: { marginsPt: MARGINS[k].sides } })}
          options={(Object.keys(MARGINS) as MarginPreset[]).map((k) => ({ value: k, label: MARGINS[k].label }))}
          className="[&_button]:px-1"
        />
        <div className="grid grid-cols-2 gap-x-2 gap-y-3">
          {margin("top", "Arriba")}
          {margin("bottom", "Abajo")}
          {margin("left", "Izquierdo")}
          {margin("right", "Derecho")}
        </div>
      </Group>
      <Group title="Cabecera">
        <div>
          <p className="mb-2 text-callout">Fondo</p>
          <DesignColorSwatches
            label="Fondo de la cabecera"
            value={doc.header.background === "none" ? null : doc.header.background}
            accent={accent}
            allowNone
            onChange={(v) => onChange({ header: { background: (v ?? "none") as DesignColor | "none" } }, "headerBackground")}
          />
        </div>
        <div>
          <SwitchProp label="Línea de color debajo" checked={doc.header.accentRule} onChange={(v) => onChange({ header: { accentRule: v } })} />
          <SwitchProp label="Repetir en todas las hojas" checked={doc.header.repeat === "everyPage"} onChange={(v) => onChange({ header: { repeat: v ? "everyPage" : "firstPage" } })} />
        </div>
      </Group>
      <Group title="Pie">
        <SwitchProp label="Línea arriba del pie" checked={doc.footer.topRule} onChange={(v) => onChange({ footer: { topRule: v } })} />
      </Group>
    </div>
  );
}
