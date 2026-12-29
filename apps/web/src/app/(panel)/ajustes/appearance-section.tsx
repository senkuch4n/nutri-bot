"use client";

import { Check } from "lucide-react";
import type { CSSProperties } from "react";
import { SETTINGS_TEXT as T } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { usePanelTheme } from "@/components/shell/panel-theme";
import { NumaMark } from "@/components/shell/shell-brand";
import { Button } from "@/components/ui";
import { DEFAULT_PANEL_THEME, PANEL_THEMES, panelThemeVars } from "@/lib/panel-theme";
import { SETTINGS_PILL_SOFT } from "./settings-topic";

/** Ajustes → Apariencia: el color del panel. Se aplica al tocarlo y se guarda en este navegador. */
export function AppearanceSection() {
  const { theme, setTheme } = usePanelTheme();
  const current = PANEL_THEMES.find((t) => t.id === theme) ?? PANEL_THEMES[0];

  return (
    <>
      <BrandSurface className="relative rounded-[1.75rem] p-5 sm:p-6">
        <div className="relative flex min-h-16 items-center gap-4">
          <NumaMark className="size-14" />
          <div className="min-w-0 flex-1">
            <p className="text-title-3 font-medium">{current.label}</p>
            <p className="text-callout text-foreground/75">{T.appearanceHelp}</p>
          </div>
        </div>
      </BrandSurface>

      <fieldset className="mt-7">
        <legend className="sr-only">{T.appearanceLegend}</legend>
        <div className="grid grid-cols-4 gap-x-3 gap-y-6">
          {PANEL_THEMES.map((t) => (
            <label key={t.id} className="group flex cursor-pointer flex-col items-center gap-2.5 text-center">
              <input
                type="radio"
                name="panel-theme"
                value={t.id}
                checked={t.id === theme}
                onChange={() => setTheme(t.id)}
                className="peer sr-only"
              />
              <span aria-hidden className="theme-swatch" style={panelThemeVars(t.id) as CSSProperties}>
                <Check className="theme-swatch-check" strokeWidth={2.5} />
              </span>
              <span className="text-footnote text-muted-foreground peer-checked:font-medium peer-checked:text-foreground sm:text-callout">
                {t.label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border py-5">
        <p className="text-callout text-muted-foreground">{T.appearanceScope}</p>
        {theme !== DEFAULT_PANEL_THEME ? (
          <Button type="button" variant="secondary" className={SETTINGS_PILL_SOFT} onClick={() => setTheme(DEFAULT_PANEL_THEME)}>
            {T.appearanceReset}
          </Button>
        ) : null}
      </div>
    </>
  );
}
