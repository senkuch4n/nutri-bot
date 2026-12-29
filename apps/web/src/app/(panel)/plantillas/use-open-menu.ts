"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import type { Weekday } from "@nutri-bot/core";
import { addressWriter } from "@/components/template-editor/address";
import { parseDayParam, toDayParam } from "@/components/weekly-menu/day-param";
import type { DaySelection } from "@/components/weekly-menu/day-selector";
import { isPlainLeftClick } from "@/lib/motion";
import { DAY_PARAM, MENU_PARAM, dayInHref, editedInHref, hrefWithMenu, menuInHref } from "./library";

interface Open {
  menu: string | null;
  day: DaySelection | null;
}
const keyOf = ({ menu, day }: Open) => `${menu ?? ""}|${day ?? ""}`;
const openIn = (href: string): Open => ({ menu: menuInHref(href), day: dayInHref(href) });

/** Qué hay detrás de esta entrada del historial: la lista (teléfono), o el mismo menú leyéndose. */
interface Entry {
  fromMenuList?: true;
  fromReader?: true;
}
/** Lo nuestro, sin lo de Next: si lo viera, creería que la escribió él y no actualizaría su dirección. */
function entry(): Entry | null {
  const { fromMenuList, fromReader } = (window.history.state ?? {}) as Entry;
  return fromMenuList || fromReader ? { ...(fromMenuList && { fromMenuList }), ...(fromReader && { fromReader }) } : null;
}

/**
 * El menú abierto y su día, que viven en la dirección: leyéndose (/plantillas?menu=) o editándose (/plantillas/<id>). Elegir un menú suma
 * un paso al historial; recorrerlos con las flechas o cambiar de día no, y se escribe donde se queda (addressWriter). Leer no le pide nada
 * al servidor. Escribir la dirección interrumpe en Next lo que se está guardando: por eso espera (`whenSaved`).
 */
export function useOpenMenu(whenSaved: (then: () => void) => void) {
  const router = useRouter();
  const search = useSearchParams();
  const edited = useParams<{ id?: string }>().id ?? null;
  const [open, setOpen] = useState<Open>(() => ({ menu: edited ?? search.get(MENU_PARAM), day: parseDayParam(search.get(DAY_PARAM)) }));
  /** Se vuelve de editar: el menú se lee ya, sin esperar a que Next cambie de página. */
  const [leaving, setLeaving] = useState(false);
  // El gesto de volver del navegador ya movió la pantalla: no se repite el movimiento.
  const [alreadyMoved, setAlreadyMoved] = useState(false);
  /** Se le pidió a Next otra página, y todavía no llegó. */
  const [moving, setMoving] = useState(false);
  const now = useRef({ open, leaving });
  /** Lo último que dice la dirección y esta pantalla ya sabe. */
  const known = useRef(keyOf(open));
  /** Cómo tiene que quedar la entrada a la que se está volviendo. */
  const back = useRef<Open | null>(null);

  const show = useCallback((next: Open, moved = false) => {
    now.current.open = next;
    setAlreadyMoved(moved);
    setOpen(next);
  }, []);
  const leave = useCallback((is: boolean) => {
    now.current.leaving = is;
    setLeaving(is);
  }, []);
  /** Todavía dice que se edita, pero ya se eligió otra cosa. */
  const isLeaving = () => now.current.leaving && editedInHref(window.location.href) !== null;

  const [writer] = useState(() =>
    addressWriter(
      () => (isLeaving() ? `${window.location.origin}/plantillas` : window.location.href),
      (href) => {
        known.current = keyOf(openIn(href));
        if (isLeaving()) {
          setMoving(true);
          router.push(href, { scroll: false });
        } else window.history.replaceState(entry(), "", href);
      },
      whenSaved,
    ),
  );

  const follow = useCallback(
    (moved: boolean) => {
      writer.cancel();
      const next = openIn(window.location.href);
      known.current = keyOf(next);
      show(next, moved);
    },
    [writer, show],
  );
  // Un link a Plantillas (la barra del panel, «Menús») solo cambia la dirección: Next no vuelve a montar la pantalla. También al volver
  // de otra, que puede salir de la caché con otro menú. Next avisa tarde de lo que se eligió acá: eso ya se sabe y no se repite.
  const wasEdited = useRef(edited);
  useLayoutEffect(() => {
    setMoving(false);
    if (wasEdited.current !== edited) {
      wasEdited.current = edited;
      leave(false);
      if (edited !== null) window.history.replaceState({ ...entry(), fromReader: true }, "");
    }
    if (keyOf(openIn(window.location.href)) !== known.current) follow(false);
  }, [edited, search, follow, leave]);

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      const { href, pathname } = window.location;
      const editing = editedInHref(href) !== null;
      // Atrás hacia otra pantalla: esta se queda como está hasta irse.
      if (!editing && pathname !== "/plantillas") return writer.cancel();
      setMoving(editing !== (wasEdited.current !== null));
      const want = back.current;
      back.current = null;
      if (want && !editing && keyOf(want) !== keyOf(openIn(href))) {
        // La entrada a la que se vuelve decía otra cosa (se recorrió la lista con las flechas, o se cambió de día editando).
        window.history.replaceState(want.menu === null ? null : entry(), "", hrefWithMenu(href, want.menu, want.day));
      }
      leave(!editing && wasEdited.current !== null);
      follow(!want && (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true);
    };
    // Antes de irse por un link, la dirección dice lo que se ve: Atrás vuelve a eso.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest("a[href]");
      // «Listo» lleva el día él mismo, cuando termina de guardar.
      if (link && !(link.matches("[data-mode-action]") && editedInHref(window.location.href) !== null)) writer.flush();
      if (link && isPlainLeftClick(event)) setMoving(true);
    };
    // Recargar abre lo último que se eligió, aunque todavía no se hubiera escrito.
    window.addEventListener("beforeunload", writer.flush);
    window.addEventListener("popstate", onPopState);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", writer.flush);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onClick, true);
      writer.cancel();
    };
  }, [writer, follow, leave]);

  const actions = useMemo(
    () => ({
      pick(menu: string) {
        const { href } = window.location;
        const editing = editedInHref(href) !== null;
        const from = menuInHref(href);
        if (editing && !now.current.leaving && from === menu) return;
        writer.cancel();
        show({ menu, day: from === menu ? now.current.open.day : null });
        if (!editing && from === menu) return;
        known.current = keyOf({ menu, day: null });
        const next = hrefWithMenu(href, menu);
        if (editing) {
          leave(true);
          setMoving(true);
          router.push(next, { scroll: false });
          return;
        }
        // Solo si lo de atrás es la lista: en una pantalla ancha puede ser otro menú.
        window.history.pushState(from === null ? { fromMenuList: true } : null, "", next);
      },
      browse(menu: string) {
        if (editedInHref(window.location.href) !== null) leave(true);
        show({ menu, day: null });
        writer.update({ [MENU_PARAM]: menu, [DAY_PARAM]: null });
      },
      setDay(day: DaySelection) {
        const { menu } = now.current.open;
        show({ menu, day });
        const editing = editedInHref(window.location.href) !== null && !now.current.leaving;
        writer.update({ [MENU_PARAM]: editing ? null : menu, [DAY_PARAM]: toDayParam(day) });
      },
      /** Vuelve a la lista (teléfono): por el historial si se llegó desde ella. */
      close() {
        writer.cancel();
        const list = { menu: null, day: null };
        if (entry()?.fromMenuList) {
          back.current = list;
          window.history.back();
          return;
        }
        known.current = keyOf(list);
        window.history.replaceState(null, "", hrefWithMenu(window.location.href, null));
        show(list);
      },
      /** De editar a leer el mismo menú: por el historial si se llegó desde ahí, así Atrás no vuelve a pasar por editar. */
      done(day: Weekday | null) {
        const { href } = window.location;
        const next = { menu: menuInHref(href), day };
        writer.cancel();
        if (entry()?.fromReader) {
          back.current = next;
          window.history.back();
          return;
        }
        known.current = keyOf(next);
        show(next);
        leave(true);
        setMoving(true);
        router.replace(hrefWithMenu(href, next.menu, day), { scroll: false });
      },
    }),
    [writer, show, leave, router],
  );

  return { open, editing: leaving ? null : edited, alreadyMoved, moving, ...actions };
}
