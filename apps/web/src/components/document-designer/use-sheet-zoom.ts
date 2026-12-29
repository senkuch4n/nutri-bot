"use client";

// Zoom de la hoja, igual en los dos editores: se abre al ancho que hay, y pellizcar en el trackpad (o Control + rueda)
// acerca hacia donde está el puntero sin mover la página.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { A4_PT } from "./canvas-blocks";
import { ZOOM_MAX, ZOOM_MIN } from "./designer-topbar";

/** Al abrir, la hoja no pasa de este zoom: más grande, no se ve cómo queda. */
const COMFORTABLE_ZOOM = 1.15;

export function useSheetZoom(areaRef: RefObject<HTMLElement | null>, sheetRef: RefObject<HTMLElement | null>) {
  const [zoom, setZoom] = useState(1);
  const fit = useCallback(
    (limit = ZOOM_MAX) => {
      const el = areaRef.current;
      if (!el) return;
      const z = (el.clientWidth - 96) / A4_PT.width;
      setZoom(Math.min(limit, Math.max(ZOOM_MIN, Math.floor(z * 20) / 20)));
    },
    [areaRef],
  );
  useLayoutEffect(() => fit(COMFORTABLE_ZOOM), [fit]);

  const anchor = useRef<{ x: number; y: number; sheetX: number; sheetY: number } | null>(null);
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const sheet = sheetRef.current?.getBoundingClientRect();
      if (sheet) anchor.current = { x: e.clientX, y: e.clientY, sheetX: (e.clientX - sheet.left) / sheet.width, sheetY: (e.clientY - sheet.top) / sheet.height };
      setZoom((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * Math.exp(-Math.max(-40, Math.min(40, e.deltaY)) * 0.008))));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [areaRef, sheetRef]);
  useLayoutEffect(() => {
    const [at, el, sheet] = [anchor.current, areaRef.current, sheetRef.current?.getBoundingClientRect()];
    anchor.current = null;
    if (!at || !el || !sheet) return;
    el.scrollLeft += sheet.left + at.sheetX * sheet.width - at.x;
    el.scrollTop += sheet.top + at.sheetY * sheet.height - at.y;
  }, [zoom, areaRef, sheetRef]);

  return { zoom, setZoom, fit };
}
