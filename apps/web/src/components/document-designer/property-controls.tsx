"use client";

// Controles con los que se personaliza un diseño: los usan la barra del bloque (block-toolbar.tsx) y el panel «Estilo»
// (document-properties.tsx). Se tocan o se arrastran, y el cambio se ve en la hoja en el momento. Cada uno respeta su
// rango; el contrato vuelve a validar todo al guardar.
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import { Ban, Check, ChevronDown, Minus, Pipette, Plus } from "lucide-react";
import { type DesignColor } from "@nutri-bot/core/document-design";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/primitives/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/primitives/popover";
import { Switch } from "@/components/primitives/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/primitives/tooltip";
import { pdfColors } from "@/lib/pdf-theme";
import { cn } from "@/lib/utils";

const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";
export const TOOL_CLASS = cn(
  "inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl text-callout press-none transition-colors duration-hover hover:bg-overlay-hover disabled:pointer-events-none disabled:opacity-30 data-[state=open]:bg-overlay-hover",
  FOCUS,
);

/** Botón de ícono, con su nombre al pasar por encima. `pressed` = está puesto. */
export function ToolButton({ label, onClick, pressed, disabled, destructive, shortcut, children }: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  shortcut?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={pressed}
          aria-keyshortcuts={shortcut}
          disabled={disabled}
          onClick={onClick}
          className={cn(TOOL_CLASS, "w-9 [&_svg]:size-[1.125rem]", pressed && "bg-foreground/10 hover:bg-foreground/15", destructive && "text-destructive")}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Botón que abre un panel chico con más controles. Los cambios se ven en la hoja con el panel abierto. */
export function ToolPopover({ label, icon, text, wide, className, open, onOpenChange, children }: {
  label: string;
  icon?: ReactNode;
  text?: string;
  /** El ícono trae su propio ancho. */
  wide?: boolean;
  className?: string;
  /** Para abrirlo desde afuera; sin esto se maneja solo. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button type="button" aria-label={label} className={cn(TOOL_CLASS, text || wide ? "px-2.5" : "w-9", "[&_svg]:size-[1.125rem]")}>
              {icon}
              {text ? (
                <>
                  {text}
                  <ChevronDown className="!size-3.5 text-tertiary" strokeWidth={2} aria-hidden />
                </>
              ) : null}
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <PopoverContent data-editor-popover aria-label={label} sideOffset={10} collisionPadding={12} className={cn("ink-accent rounded-2xl !bg-background/95", className)}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** Una opción entre varias: se lee cuál está puesta y se cambia en una lista corta. */
export function ToolPick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const current = options.find(([v]) => v === value)?.[1] ?? "";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={`${label}: ${current}`} title={label} className={cn(TOOL_CLASS, "px-2.5")}>
          {current}
          <ChevronDown className="size-3.5 text-tertiary" strokeWidth={2} aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" sideOffset={10} data-editor-popover className="ink-accent rounded-2xl !bg-background/95">
        <DropdownMenuRadioGroup value={value} onValueChange={(v) => onChange(v as T)}>
          {options.map(([v, text]) => (
            <DropdownMenuRadioItem key={v} value={v}>
              {text}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const round = (n: number) => Math.round(n * 100) / 100;
const shown = (n: number) => String(n).replace(".", ",");

/** Número con − y +. También se escribe: fuera de rango no se aplica, y al salir vuelve al vigente. */
export function Stepper({ label, value, min, max, step = 1, integer, unit, onChange, className }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  unit?: string;
  onChange: (value: number) => void;
  className?: string;
}) {
  const [text, setText] = useState(shown(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(shown(value));
  }, [value, focused]);
  const parse = (raw: string) => {
    const n = Number(raw.trim().replace(",", "."));
    return raw.trim() !== "" && Number.isFinite(n) && n >= min && n <= max && (!integer || Number.isInteger(n)) ? n : null;
  };
  const nudge = (by: number) => {
    const next = Math.min(max, Math.max(min, round(value + by)));
    setText(shown(next));
    if (next !== value) onChange(next);
  };
  const button = "grid size-7 shrink-0 place-items-center rounded-lg press-none transition-colors duration-hover hover:bg-overlay-hover disabled:pointer-events-none disabled:opacity-30";
  return (
    <div role="group" aria-label={label} title={label} className={cn("inline-flex h-9 shrink-0 items-center rounded-xl bg-foreground/[0.045] px-1", className)}>
      <button type="button" aria-label={`${label}: menos`} disabled={value <= min} onClick={() => nudge(-step)} className={cn(button, FOCUS)}>
        <Minus className="size-3.5" strokeWidth={2} aria-hidden />
      </button>
      <input
        aria-label={unit ? `${label} (${unit})` : label}
        inputMode="decimal"
        autoComplete="off"
        value={text}
        aria-invalid={parse(text) === null || undefined}
        onFocus={(e) => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          setText(e.target.value);
          const n = parse(e.target.value);
          if (n !== null && n !== value) onChange(n);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            nudge(e.key === "ArrowUp" ? step : -step);
          } else if (e.key === "Enter") e.currentTarget.blur();
        }}
        className="h-7 w-9 min-w-0 flex-1 rounded-md bg-transparent text-center text-callout tabular-nums outline-none focus:bg-background focus:shadow-focus aria-[invalid]:text-destructive"
      />
      {unit ? <span aria-hidden className="-ml-0.5 pr-0.5 text-footnote text-muted-foreground">{unit}</span> : null}
      <button type="button" aria-label={`${label}: más`} disabled={value >= max} onClick={() => nudge(step)} className={cn(button, FOCUS)}>
        <Plus className="size-3.5" strokeWidth={2} aria-hidden />
      </button>
    </div>
  );
}

/** Medida que se arrastra: la hoja la sigue mientras tanto. */
export function SliderProp({ label, value, min, max, step = 1, unit = "pt", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void }) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between text-callout">
        <label htmlFor={id}>{label}</label>
        <span className="tabular-nums text-muted-foreground">
          {shown(value)} {unit}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={`${shown(value)} ${unit}`}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--fill": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        className="designer-range"
      />
    </div>
  );
}

export function SwitchProp({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex min-h-9 items-center justify-between gap-3">
      <label htmlFor={id} className="text-callout">
        {label}
      </label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}

// ─── Color ──────────────────────────────────────────────────────────────────────

export type SwatchOption = { value: string; label: string; css: string | null };

/** Colores para partir: se eligen de un toque; cualquier otro, con «Otro color». */
export const DESIGN_PALETTE: readonly SwatchOption[] = [
  ["#1F7A4D", "Verde"],
  ["#2F6F73", "Petróleo"],
  ["#2B5C8A", "Azul"],
  ["#6B4FA0", "Violeta"],
  ["#B0476B", "Frambuesa"],
  ["#C4532D", "Terracota"],
  ["#B98518", "Mostaza"],
].map(([value, label]) => ({ value: value!, label: label!, css: value! }));

export const DESIGN_TOKEN_LABEL = { accent: "Acento", text: "Texto", muted: "Gris", subtle: "Gris claro", white: "Blanco" } as const;

/** Color que se ve para un valor del contrato. */
export function swatchCss(value: DesignColor | null, accent: string): string | null {
  if (value === null) return null;
  if (value === "accent") return accent;
  if (value === "white") return "#FFFFFF";
  if (value === "text" || value === "muted" || value === "subtle") return pdfColors[value];
  return value;
}

/** La paleta sin el color que ya está al lado con otro nombre (el acento), salvo que sea el elegido. */
const paletteBeside = (shown: string, value: string | null) => DESIGN_PALETTE.filter((o) => o.value === value || o.value !== shown.toUpperCase());

/** Con qué se dibuja el tilde sobre un color para que se vea. */
function inkOn(css: string): string {
  const n = parseInt(css.slice(1), 16);
  return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11 > 150 ? "#1D1D1F" : "#FFFFFF";
}

/** Muestras de color: las opciones, y «Otro color» con el selector del sistema. */
export function Swatches({ label, value, options, custom, onPick, onCustom }: {
  label: string;
  value: string;
  options: readonly SwatchOption[];
  /** Con qué color abre «Otro color». */
  custom: string;
  onPick: (value: string) => void;
  onCustom: (hex: `#${string}`) => void;
}) {
  const known = options.some((o) => o.value === value);
  const dot = "relative grid size-8 place-items-center rounded-full ring-1 ring-inset ring-black/10 transition-transform duration-hover ease-out-soft motion-safe:hover:scale-110 motion-safe:active:scale-95";
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-label={o.label}
          title={o.label}
          aria-pressed={o.value === value}
          onClick={() => onPick(o.value)}
          className={cn(dot, FOCUS)}
          style={{ background: o.css ?? "#fff" }}
        >
          {o.value === value ? (
            <Check className="size-4" strokeWidth={2.5} style={{ color: o.css ? inkOn(o.css) : undefined }} aria-hidden />
          ) : o.css === null ? (
            <Ban className="size-4 text-tertiary" strokeWidth={1.75} aria-hidden />
          ) : null}
        </button>
      ))}
      <label
        title="Otro color"
        className={cn(dot, "cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-ring")}
        style={{ background: known ? "conic-gradient(from 90deg, #e8705f, #e6b84c, #6fae6b, #4a90b8, #8a6bc0, #d0628f, #e8705f)" : custom }}
      >
        {known ? <Pipette className="size-3.5 text-white" strokeWidth={2} aria-hidden /> : <Check className="size-4" strokeWidth={2.5} style={{ color: inkOn(custom) }} aria-hidden />}
        <input
          type="color"
          aria-label={`${label}: otro color`}
          value={custom.toLowerCase()}
          onChange={(e) => onCustom(e.target.value.toUpperCase() as `#${string}`)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}

/** Acento del documento: el de Ajustes o uno propio. */
export function AccentSwatches({ value, accent, settingsAccent, onChange }: { value: string; accent: string; settingsAccent: string; onChange: (accent: "settings" | `#${string}`, custom?: boolean) => void }) {
  return (
    <Swatches
      label="Color de acento"
      value={value}
      options={[{ value: "settings", label: "El de Ajustes", css: settingsAccent }, ...paletteBeside(settingsAccent, value)]}
      custom={accent}
      onPick={(v) => onChange(v as "settings" | `#${string}`)}
      onCustom={(hex) => onChange(hex, true)}
    />
  );
}

/** Muestras para un color de un bloque: primero los del documento (siguen al acento), después la paleta. */
export function DesignColorSwatches({ label, value, accent, allowNone, onChange }: { label: string; value: DesignColor | null; accent: string; allowNone?: boolean; onChange: (v: DesignColor | null) => void }) {
  const tokens = (Object.keys(DESIGN_TOKEN_LABEL) as (keyof typeof DESIGN_TOKEN_LABEL)[]).map((t) => ({ value: t as string, label: DESIGN_TOKEN_LABEL[t], css: swatchCss(t, accent) }));
  return (
    <Swatches
      label={label}
      value={value ?? "none"}
      options={[...(allowNone ? [{ value: "none", label: "Sin color", css: null }] : []), ...tokens, ...paletteBeside(accent, value)]}
      custom={swatchCss(value, accent) ?? accent}
      onPick={(v) => onChange(v === "none" ? null : (v as DesignColor))}
      onCustom={onChange}
    />
  );
}
