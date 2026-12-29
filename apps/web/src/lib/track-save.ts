"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef } from "react";
import { notify } from "./notify";

export type SaveResult = { ok: true } | { ok: false; error?: string };
/** Recibe lo que se está guardando y devuelve cómo salió. */
export type TrackSave = <T extends { ok: boolean }>(saving: Promise<T>) => Promise<T>;

/** Algo escrito que se guarda recién cuando se manda (un formulario). */
export interface Unsent {
  /** Qué se pierde, para decirlo entero: "No se agregó «Mate cocido» a Desayuno." */
  lost: string;
  /** El botón que lo manda: "Agregar". */
  action: string;
  send: () => Promise<SaveResult>;
}

/** Quien lleva la cuenta de lo que se escribe y se guarda en una pantalla (Plantillas: save-tracker.ts). */
export interface SaveScope {
  track: TrackSave;
  /** `peek`: qué hay sin mandar en este momento; `show` lo trae a la vista. Devuelve cómo dejar de mirarlo. */
  hold: (key: string, peek: () => Unsent | null, show: () => void) => () => void;
  send: (key: string, unsent: Unsent) => Promise<SaveResult>;
}

/** Sin nadie que lleve la cuenta, no cambia nada: así siguen los planes de los pacientes. */
export const SaveScopeContext = createContext<SaveScope | null>(null);

const untracked: TrackSave = (saving) => saving;
/** Para que la pantalla que lo pida sepa cuándo se está guardando algo y si salió bien. */
export const useTrackSave = (): TrackSave => useContext(SaveScopeContext)?.track ?? untracked;

/**
 * Un formulario a medio llenar no se pierde sin aviso: si se cierra la pestaña se pregunta, y si se va de la pantalla se dice qué quedó sin
 * mandar y se lo puede mandar desde ahí. Devuelve cómo mandarlo; si falla y ya no está a la vista, también se avisa.
 */
export function useUnsent(key: string, peek: () => Unsent | null, show: () => void): (unsent: Unsent) => Promise<SaveResult> {
  const scope = useContext(SaveScopeContext);
  const now = useRef({ peek, show });
  useLayoutEffect(() => {
    now.current = { peek, show };
  });
  // De layout: al irse, el formulario todavía está en la página y se puede leer.
  useLayoutEffect(() => scope?.hold(key, () => now.current.peek(), () => now.current.show()), [scope, key]);
  return useCallback((unsent) => (scope ? scope.send(key, unsent) : unsent.send()), [scope, key]);
}

/** Lo que como mucho tarda en irse un cuadro que se cierra. */
const GONE_MS = 1000;

/** Para una falla que su cuadro ya no puede mostrar, porque se cerró o se fue de la pantalla: la dice un aviso. Si sigue abierto, nada. */
export function useNoticeWhenGone(): (text: string) => void {
  const scope = useContext(SaveScopeContext);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  return useCallback((text) => {
    if (!scope) return;
    const tell = () => !here.current && notify.error(text);
    // Un cuadro que se está cerrando todavía está, pero ya no se lee: se mira de nuevo cuando terminó de irse.
    if (here.current) setTimeout(tell, GONE_MS);
    else tell();
  }, [scope]);
}
