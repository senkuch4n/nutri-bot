"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { addressWriter } from "@/components/template-editor/address";
import { MENU_PARAM, hrefWithMenu, menuInHref } from "./library";

/** Lo nuestro de esta entrada del historial, sin lo de Next: si lo viera, creería que la escribió él y no actualizaría su dirección. */
const entry = () => ((window.history.state as { fromMenuList?: boolean } | null)?.fromMenuList ? { fromMenuList: true } : null);

/**
 * El menú abierto, que vive en la dirección (?menu=): se puede compartir y Atrás funciona. Elegir uno suma un paso al historial;
 * recorrerlos con las flechas no, y la dirección se escribe donde se queda (addressWriter). Sin pedir nada al servidor.
 */
export function useOpenMenu(initial: string | null) {
  const [picked, setPicked] = useState(initial);
  // El gesto de volver del navegador ya movió la pantalla: no se repite el movimiento.
  const [alreadyMoved, setAlreadyMoved] = useState(false);
  const address = useSearchParams().get(MENU_PARAM);
  /** Lo último que dice la dirección y esta pantalla ya sabe. */
  const known = useRef(initial);
  const closing = useRef(false);
  const [writer] = useState(() =>
    addressWriter(
      () => window.location.href,
      (href) => {
        known.current = menuInHref(href);
        window.history.replaceState(entry(), "", href);
      },
    ),
  );

  const follow = useCallback(
    (moved: boolean) => {
      writer.cancel();
      known.current = menuInHref(window.location.href);
      setAlreadyMoved(moved);
      setPicked(known.current);
    },
    [writer],
  );
  // Un link a Plantillas (la barra del panel, «Menús») solo cambia la dirección: Next no vuelve a montar la pantalla. También al volver
  // de otra, que puede salir de la caché con otro menú. Next avisa tarde de lo que se eligió acá: eso ya se sabe y no se repite.
  useLayoutEffect(() => {
    if (menuInHref(window.location.href) !== known.current) follow(false);
  }, [address, follow]);

  useEffect(() => {
    const path = window.location.pathname;
    const onPopState = (event: PopStateEvent) => {
      // Atrás hacia otra pantalla: esta se queda como está hasta irse.
      if (window.location.pathname !== path) return writer.cancel();
      if (closing.current && menuInHref(window.location.href) !== null) {
        // La entrada de la lista ya decía otro menú (se la recorrió con las flechas): se vuelve a la lista igual.
        window.history.replaceState(null, "", hrefWithMenu(window.location.href, null));
      }
      const moved = !closing.current && (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true;
      closing.current = false;
      follow(moved);
    };
    // Antes de irse por un link, la dirección dice el menú que se ve: Atrás vuelve a ese.
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element).closest("a[href]")) writer.flush();
    };
    window.addEventListener("popstate", onPopState);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onClick, true);
      writer.cancel();
    };
  }, [writer, follow]);

  const open = useCallback(
    (id: string) => {
      writer.cancel();
      setAlreadyMoved(false);
      setPicked(id);
      const { href } = window.location;
      const from = menuInHref(href);
      if (from === id) return;
      known.current = id;
      // Solo si lo de atrás es la lista: en una pantalla ancha puede ser otro menú.
      window.history.pushState(from === null ? { fromMenuList: true } : null, "", hrefWithMenu(href, id));
    },
    [writer],
  );
  const browse = useCallback(
    (id: string) => {
      setPicked(id);
      writer.update({ [MENU_PARAM]: id }, false);
    },
    [writer],
  );
  /** Vuelve a la lista (teléfono): por el historial si se llegó desde ella. */
  const close = useCallback(() => {
    writer.cancel();
    setAlreadyMoved(false);
    if (entry()) {
      closing.current = true;
      window.history.back();
      return;
    }
    known.current = null;
    window.history.replaceState(null, "", hrefWithMenu(window.location.href, null));
    setPicked(null);
  }, [writer]);

  return { picked, alreadyMoved, open, browse, close };
}
