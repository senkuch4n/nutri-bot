"use client";

// HU-032a-2 (SDD 8.3): controles del panel derecho (propiedades de bloque y de documento). Cada control
// muestra su etiqueta visible y valida su rango antes de avisar el cambio; el contrato vuelve a
// validar todo al guardar.
import { useEffect, useId, useState, type ReactNode } from "react";
import { AlignCenter, AlignLeft, AlignRight } from "lucide-react";
import { DESIGN_COLOR_TOKENS, type DesignAlign, type DesignColor, type IfMissing } from "@nutri-bot/core/document-design";
import { Switch } from "@/components/primitives/switch";
import { SegmentedControl } from "@/components/segmented-control";
import { Input, Select, Textarea } from "@/components/ui";
import { DEFAULT_PDF_ACCENT, pdfColors } from "@/lib/pdf-theme";

export function PropSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-border px-4 py-4 last:border-b-0">
      <h3 className="text-footnote font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-subheadline font-medium">
        {label}
      </label>
      {children}
      {hint ? <p className="text-footnote text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

/** Número con rango. Mientras se escribe un valor fuera de rango no se aplica; al salir vuelve al vigente. */
export function NumberProp({
  label,
  value,
  min,
  max,
  step = 1,
  integer = false,
  unit = "pt",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const parsed = Number(text.replace(",", "."));
  const valid = text.trim() !== "" && Number.isFinite(parsed) && parsed >= min && parsed <= max && (!integer || Number.isInteger(parsed));
  return (
    <Row label={label} htmlFor={id} hint={valid ? undefined : `Entre ${min} y ${max}${integer ? ", sin decimales" : ""}.`}>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          inputMode="decimal"
          value={text}
          aria-invalid={valid ? undefined : true}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value.replace(",", "."));
            if (e.target.value.trim() !== "" && Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n))) onChange(n);
          }}
          onBlur={() => setText(String(value))}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            const next = Math.min(max, Math.max(min, Math.round((value + (e.key === "ArrowUp" ? step : -step)) * 100) / 100));
            onChange(next);
          }}
          className="h-8 w-24 tabular-nums"
        />
        <span className="text-footnote text-muted-foreground">{unit}</span>
      </div>
    </Row>
  );
}

export function SelectProp<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <Row label={label} htmlFor={id}>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className="h-8">
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </Select>
    </Row>
  );
}

export function SwitchProp({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <label htmlFor={id} className="text-subheadline font-medium">
          {label}
        </label>
        {hint ? <p className="text-footnote text-muted-foreground">{hint}</p> : null}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

export function SegmentProp<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-subheadline font-medium">{label}</p>
      <SegmentedControl aria-label={label} value={value} onValueChange={onChange} options={options} size="sm" fullWidth />
    </div>
  );
}

export function AlignProp({ value, onChange }: { value: DesignAlign; onChange: (v: DesignAlign) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-subheadline font-medium">Alineación</p>
      <SegmentedControl
        aria-label="Alineación"
        value={value}
        onValueChange={onChange}
        size="sm"
        fullWidth
        options={[
          { value: "left", label: null, icon: AlignLeft, "aria-label": "Izquierda" },
          { value: "center", label: null, icon: AlignCenter, "aria-label": "Centro" },
          { value: "right", label: null, icon: AlignRight, "aria-label": "Derecha" },
        ]}
      />
    </div>
  );
}

const TOKEN_LABEL: Record<(typeof DESIGN_COLOR_TOKENS)[number], string> = {
  text: "Texto",
  muted: "Gris",
  accent: "Acento",
  subtle: "Gris claro",
  white: "Blanco",
};

/** Color: un token del tema o un hex propio (input type=color). */
export function ColorProp({
  label,
  value,
  accent,
  onChange,
  allowNone,
}: {
  label: string;
  value: DesignColor | null;
  accent: string;
  onChange: (v: DesignColor | null) => void;
  allowNone?: boolean;
}) {
  const id = useId();
  const isToken = value !== null && (DESIGN_COLOR_TOKENS as readonly string[]).includes(value);
  const mode = value === null ? "none" : isToken ? value : "custom";
  const swatch =
    value === null
      ? "transparent"
      : value === "accent"
        ? accent
        : value === "white"
          ? "#FFFFFF"
          : isToken
            ? pdfColors[value as "text" | "muted" | "subtle"]
            : value;
  return (
    <Row label={label} htmlFor={id}>
      <div className="flex items-center gap-2">
        <span aria-hidden className="size-6 shrink-0 rounded-full ring-1 ring-black/15" style={{ background: swatch }} />
        <Select
          id={id}
          value={mode}
          className="h-8"
          onChange={(e) => {
            const v = e.target.value;
            if (v === "none") onChange(null);
            else if (v === "custom") onChange((isToken || value === null ? accent || DEFAULT_PDF_ACCENT : value) as DesignColor);
            else onChange(v as DesignColor);
          }}
        >
          {allowNone ? <option value="none">Sin color</option> : null}
          {DESIGN_COLOR_TOKENS.map((t) => (
            <option key={t} value={t}>
              {TOKEN_LABEL[t]}
            </option>
          ))}
          <option value="custom">Propio…</option>
        </Select>
        {mode === "custom" && value ? (
          <input
            type="color"
            aria-label={`${label}: color propio`}
            value={value.toLowerCase()}
            onChange={(e) => onChange(e.target.value.toUpperCase() as DesignColor)}
            className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-input bg-background p-0.5"
          />
        ) : null}
      </div>
    </Row>
  );
}

export function IfMissingProp({ value, onChange }: { value: IfMissing; onChange: (v: IfMissing) => void }) {
  return (
    <SegmentProp
      label="Si no hay dato"
      value={value}
      onChange={onChange}
      options={[
        { value: "hide", label: "Ocultar" },
        { value: "showUnavailable", label: "Mostrar “No disponible”" },
      ]}
    />
  );
}

export function TextProp({
  label,
  value,
  maxLength,
  required,
  multiline,
  onChange,
  hint,
}: {
  label: string;
  value: string;
  maxLength: number;
  required?: boolean;
  multiline?: boolean;
  onChange: (v: string) => void;
  hint?: string;
}) {
  const id = useId();
  const empty = required && value.trim() === "";
  const message = empty ? "No puede quedar vacío." : hint;
  return (
    <Row label={label} htmlFor={id} hint={message}>
      {multiline ? (
        <Textarea id={id} value={value} maxLength={maxLength} rows={5} aria-invalid={empty || undefined} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <Input id={id} value={value} maxLength={maxLength} aria-invalid={empty || undefined} onChange={(e) => onChange(e.target.value)} className="h-8" />
      )}
    </Row>
  );
}
