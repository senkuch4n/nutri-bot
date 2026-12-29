"use client";

import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import {
  DEFAULT_PANEL_THEME,
  PANEL_THEME_COOKIE,
  panelThemeCss,
  panelThemeFromCookies,
  type PanelThemeId,
} from "@/lib/panel-theme";

const ThemeContext = createContext<{ theme: PanelThemeId; setTheme: (id: PanelThemeId) => void }>({
  theme: DEFAULT_PANEL_THEME,
  setTheme: () => {},
});

/** El tema de color del panel y cómo cambiarlo. Lo necesita quien dibuja en un canvas: el resto lo toma del CSS. */
export const usePanelTheme = () => useContext(ThemeContext);

const useClientLayoutEffect = typeof window === "undefined" ? () => {} : useLayoutEffect;

/** Tema de color del panel. La regla sale en el HTML del servidor, así no se llega a ver el verde al cargar; vive acá y
 *  no en `<html>` para no teñir el portal del paciente ni las páginas públicas. */
export function PanelThemeProvider({ initial, children }: { initial: PanelThemeId; children: ReactNode }) {
  const [theme, setCurrent] = useState(initial);

  // Next puede volver a montar el panel con un render guardado de antes del cambio: manda la cookie.
  useClientLayoutEffect(() => {
    try {
      setCurrent(panelThemeFromCookies(document.cookie));
    } catch {
      // Sin acceso a cookies queda el del servidor.
    }
  }, []);

  const setTheme = useCallback((id: PanelThemeId) => {
    try {
      document.cookie = `${PANEL_THEME_COOKIE}=${id}; path=/; max-age=31536000; samesite=lax`;
    } catch {
      // Con las cookies bloqueadas, el tema dura hasta recargar.
    }
    const apply = () => flushSync(() => setCurrent(id));
    // Toda la pantalla cambia de color a la vez, con un solo fundido.
    if (!document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) apply();
    else document.startViewTransition(apply);
  }, []);

  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  const css = panelThemeCss(theme);
  return (
    <ThemeContext.Provider value={value}>
      {css ? <style>{css}</style> : null}
      {children}
    </ThemeContext.Provider>
  );
}
