"use client";

// HU-032a-2 (SDD 8.1 3a, D17): con cambios sin guardar, el editor pregunta antes de salir.
// - Cerrar o recargar la pestaña: `beforeunload` (el texto lo pone el navegador).
// - Botón "atrás" del navegador: al quedar sucio se agrega una entrada centinela al historial (con el
//   mismo estado del router de Next, que si no recarga la página). Al volver, el centinela se va, se
//   pregunta y, si la persona se queda, se vuelve a poner.
// - Botón "Volver" del editor: lo maneja el shell con `confirmLeave`.
import { useEffect, useRef } from "react";

const SENTINEL = "numaDesignerGuard";

export function useUnsavedGuard(dirty: boolean, confirmLeave: () => Promise<boolean>): { release: () => void } {
  const dirtyRef = useRef(dirty);
  const releasedRef = useRef(false);
  const sentinelRef = useRef(false);
  const confirmRef = useRef(confirmLeave);
  dirtyRef.current = dirty;
  confirmRef.current = confirmLeave;

  useEffect(() => {
    if (!dirty || releasedRef.current) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (releasedRef.current) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    if (!sentinelRef.current) {
      window.history.pushState({ ...(window.history.state ?? {}), [SENTINEL]: true }, "", window.location.href);
      sentinelRef.current = true;
    }
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    const onPopState = async () => {
      if (!sentinelRef.current) return;
      // Se fue el centinela: estamos en la entrada del editor.
      sentinelRef.current = false;
      if (releasedRef.current || !dirtyRef.current) {
        window.history.back();
        return;
      }
      const leave = await confirmRef.current();
      if (leave) {
        releasedRef.current = true;
        window.history.back();
      } else {
        window.history.pushState({ ...(window.history.state ?? {}), [SENTINEL]: true }, "", window.location.href);
        sentinelRef.current = true;
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return {
    /** Sale sin preguntar (después de guardar como copia o de confirmar "Salir sin guardar"). */
    release: () => {
      releasedRef.current = true;
    },
  };
}
