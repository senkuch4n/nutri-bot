"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { addressWriter } from "@/components/template-editor/address";

const PATH = "/alimentos";
const PARAM = "alimento";
/** Marca la entrada del historial que se sumó al abrir un alimento en el teléfono: detrás está la lista. */
const FROM_LIST = "fromFoodList";

export function hrefWithFood(href: string, id: string | null): string {
  const url = new URL(href);
  if (id === null) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, id);
  return url.toString();
}
export const foodInHref = (href: string): string | null => new URL(href).searchParams.get(PARAM);

const marked = () => Boolean((window.history.state as Record<string, unknown> | null)?.[FROM_LIST]);

/**
 * El alimento abierto, que vive en la dirección (/alimentos?alimento=). En una pantalla ancha, elegir reemplaza la entrada del historial:
 * se consultan muchos seguidos y Atrás tiene que salir de la pantalla. En el teléfono, abrir suma una: Atrás vuelve a la lista.
 */
export function useOpenFood() {
  const search = useSearchParams();
  const [open, setOpen] = useState(() => search?.get(PARAM) ?? null);
  // El gesto de volver del navegador ya movió la pantalla: no se repite el movimiento.
  const [alreadyMoved, setAlreadyMoved] = useState(false);
  /** Lo último que dice la dirección y esta pantalla ya sabe. */
  const known = useRef(open);
  /** La lista está en la entrada de atrás. No alcanza con leer la marca: Next la borra al revalidar una acción. */
  const behind = useRef(false);

  const show = useCallback((id: string | null, moved = false) => {
    setAlreadyMoved(moved);
    setOpen(id);
  }, []);
  // El estado no lleva la marca interna de Next, así su router se entera del cambio.
  const write = useCallback((how: "pushState" | "replaceState", href: string) => {
    known.current = foodInHref(href);
    window.history[how](behind.current ? { [FROM_LIST]: true } : null, "", href);
  }, []);
  const [writer] = useState(() => addressWriter(() => window.location.href, (href) => write("replaceState", href)));

  const follow = useCallback(
    (moved: boolean) => {
      const id = foodInHref(window.location.href);
      if (window.location.pathname !== PATH || id === known.current) return;
      writer.cancel();
      known.current = id;
      show(id, moved);
    },
    [writer, show],
  );
  // Un link a Alimentos solo cambia la dirección: Next no vuelve a montar la pantalla. Se lee la dirección y no `search`, que llega tarde.
  useLayoutEffect(() => follow(false), [search, follow]);

  useEffect(() => {
    behind.current = marked();
    const onPopState = (event: PopStateEvent) => {
      behind.current = marked();
      follow((event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true);
    };
    // Antes de irse por un link, la dirección dice lo que se ve: Atrás vuelve a eso.
    const onClick = (event: MouseEvent) => {
      if ((event.target as Element).closest("a[href]")) writer.flush();
    };
    window.addEventListener("beforeunload", writer.flush);
    window.addEventListener("popstate", onPopState);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", writer.flush);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onClick, true);
      writer.cancel();
    };
  }, [writer, follow]);

  const actions = useMemo(
    () => ({
      /** `over`: se abre por encima de la lista (teléfono). */
      pick(id: string, over: boolean) {
        writer.cancel();
        show(id);
        const { href } = window.location;
        if (foodInHref(href) === id) return;
        const enters = over && foodInHref(href) === null;
        if (enters) behind.current = true;
        write(enters ? "pushState" : "replaceState", hrefWithFood(href, id));
      },
      /** Recorrer con las flechas: se escribe donde se queda. */
      browse(id: string) {
        show(id);
        writer.update({ [PARAM]: id });
      },
      /** Vuelve a la lista (teléfono). */
      close() {
        writer.cancel();
        show(null);
        known.current = null;
        if (behind.current) window.history.back();
        else write("replaceState", hrefWithFood(window.location.href, null));
      },
    }),
    [writer, show, write],
  );
  return { open, alreadyMoved, ...actions };
}
