"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

export const DESIGN_PARAM = "diseno";
const PATH = "/plantillas/disenos";
/** Con las flechas se escribe donde se queda: Safari no deja cambiar la dirección muchas veces seguidas. */
const SETTLE_MS = 180;

export const designHref = (id: string | null) => (id === null ? PATH : `${PATH}?${DESIGN_PARAM}=${encodeURIComponent(id)}`);
const inAddress = () => new URLSearchParams(window.location.search).get(DESIGN_PARAM);

/** El diseño que se mira, que vive en la dirección. Elegir uno suma un paso a Atrás; recorrerlos con las flechas, no. */
export function useOpenDesign() {
  const search = useSearchParams();
  const [open, setOpen] = useState(() => ({ id: search.get(DESIGN_PARAM), alreadyMoved: false }));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Next avisa tarde de lo que se eligió acá: manda la dirección, que ya es la última.
  const follow = useCallback((alreadyMoved: boolean) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    const id = inAddress();
    setOpen((was) => (was.id === id ? was : { id, alreadyMoved }));
  }, []);
  useEffect(() => {
    // Con una escritura pendiente, la dirección todavía es la anterior.
    if (timer.current === undefined) follow(false);
  }, [search, follow]);
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      // El gesto de volver del navegador ya movió la pantalla.
      if (window.location.pathname === PATH) follow((event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      clearTimeout(timer.current);
    };
  }, [follow]);

  const actions = useMemo(() => {
    const cancel = () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    };
    return {
      pick(id: string) {
        cancel();
        setOpen({ id, alreadyMoved: false });
        const from = inAddress();
        if (from !== id) window.history.pushState(from === null ? { fromDesignList: true } : null, "", designHref(id));
      },
      browse(id: string) {
        cancel();
        setOpen({ id, alreadyMoved: false });
        timer.current = setTimeout(() => {
          timer.current = undefined;
          const { fromDesignList } = (window.history.state ?? {}) as { fromDesignList?: true };
          window.history.replaceState(fromDesignList ? { fromDesignList } : null, "", designHref(id));
        }, SETTLE_MS);
      },
      /** Vuelve a la lista (teléfono): por el historial si se llegó desde ella. */
      close() {
        cancel();
        if ((window.history.state as { fromDesignList?: true } | null)?.fromDesignList) return window.history.back();
        window.history.replaceState(null, "", designHref(null));
        setOpen({ id: null, alreadyMoved: false });
      },
    };
  }, []);
  return { ...open, ...actions };
}
