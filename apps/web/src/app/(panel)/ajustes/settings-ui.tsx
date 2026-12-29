"use client";

import {
  createContext,
  startTransition,
  useActionState,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { ChevronDown } from "lucide-react";
import { SETTINGS_TEXT as T } from "@nutri-bot/core";
import { Button, FormError, cn, filledInputClass } from "@/components/ui";
import { useActionToast } from "@/lib/notify";
import type { SettingsState } from "./actions";

// HU-017b-4 (D19): piezas compartidas de Ajustes. Cada grupo es su propio <form>, guarda solo lo suyo y
// avisa si quedó con cambios sin guardar; el índice marca la sección con un punto.

export type SettingsSection = "general" | "whatsapp" | "google" | "mercadopago" | "suscripcion" | "apariencia" | "pdf" | "equipo";

/** Campo de Ajustes: relleno y sin borde, como en el resto de los modales. */
export const settingsFieldClass = cn(filledInputClass, "h-11 rounded-[1rem] bg-[#f1f0f3] px-4 text-callout");
export const settingsTextareaClass = cn(settingsFieldClass, "h-auto py-3");

/** `<select>` nativo de Ajustes, con la flecha separada del borde. */
export function SettingsSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative block w-full">
      <select {...props} className={cn(settingsFieldClass, "w-full appearance-none truncate bg-none pr-11", className)} />
      <ChevronDown
        aria-hidden
        strokeWidth={1.75}
        className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}

type DirtyApi = { report: (key: string, section: SettingsSection, dirty: boolean) => void };

const DirtyContext = createContext<DirtyApi | null>(null);
const DirtySectionsContext = createContext<ReadonlySet<SettingsSection>>(new Set());

/** Junta qué grupos tienen cambios sin guardar. Lo monta el modal, que pregunta antes de cerrar. */
export function SettingsDirtyProvider({ children }: { children: ReactNode }) {
  const [dirtyKeys, setDirtyKeys] = useState<ReadonlyMap<string, SettingsSection>>(new Map());
  const report = useCallback((key: string, section: SettingsSection, dirty: boolean) => {
    setDirtyKeys((prev) => {
      if (dirty === prev.has(key)) return prev;
      const next = new Map(prev);
      if (dirty) next.set(key, section);
      else next.delete(key);
      return next;
    });
  }, []);
  const api = useMemo(() => ({ report }), [report]);
  const sections = useMemo(() => new Set(dirtyKeys.values()), [dirtyKeys]);
  const anyDirty = dirtyKeys.size > 0;

  // Cerrar o recargar con algo a medio guardar: el navegador pregunta (el texto lo pone él). Cambiar de
  // sección no avisa: las secciones quedan montadas y lo escrito no se pierde.
  useEffect(() => {
    if (!anyDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [anyDirty]);
  return (
    <DirtyContext.Provider value={api}>
      <DirtySectionsContext.Provider value={sections}>{children}</DirtySectionsContext.Provider>
    </DirtyContext.Provider>
  );
}

/** Secciones con algún grupo a medio guardar. */
export function useDirtySections(): ReadonlySet<SettingsSection> {
  return useContext(DirtySectionsContext);
}

/** El grupo avisa si tiene cambios sin guardar (y deja de avisar al desmontarse). */
export function useReportDirty(section: SettingsSection, dirty: boolean): void {
  const api = useContext(DirtyContext);
  const key = useId();
  useEffect(() => {
    api?.report(key, section, dirty);
  }, [api, key, section, dirty]);
  useEffect(() => () => api?.report(key, section, false), [api, key, section]);
}

type Values = Record<string, string>;

function sameValues(a: Values, b: Values): boolean {
  return Object.keys(a).every((k) => a[k] === b[k]);
}

/**
 * Form de un grupo con campos controlados: arranca con lo guardado, sabe si está "sucio" y, al guardar
 * bien, toma lo enviado como lo nuevo guardado. Se despacha a mano (no `<form action>`) para que React 19
 * no resetee el form: con un error, lo tipeado queda. El doble clic no manda dos veces (`pending`).
 */
export function useSettingsForm<V extends Values>(
  section: SettingsSection,
  saved: V,
  action: (prev: SettingsState, fd: FormData) => Promise<SettingsState>,
) {
  const [values, setValues] = useState<V>(saved);
  const [baseline, setBaseline] = useState<V>(saved);
  const submitted = useRef<V>(saved);
  const [state, dispatch, pending] = useActionState(action, { ok: false } satisfies SettingsState);
  useActionToast(state, { success: T.saved });

  // Lo guardado cambió en el servidor (la página se revalidó): pasa a ser la base.
  const savedKey = JSON.stringify(saved);
  useEffect(() => {
    setBaseline(JSON.parse(savedKey) as V);
  }, [savedKey]);

  useEffect(() => {
    if (state.ok) setBaseline(submitted.current);
  }, [state]);

  const dirty = !sameValues(values, baseline);
  useReportDirty(section, dirty);

  const set = useCallback(<K extends keyof V>(key: K, value: V[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  }, []);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const fd = new FormData(e.currentTarget);
    submitted.current = values;
    startTransition(() => dispatch(fd));
  }

  return { values, set, dirty, pending, error: state.ok ? undefined : state.error, onSubmit };
}

/** "Guardar" aparece recién cuando hay algo para guardar y queda a la vista aunque el formulario sea largo. */
export function SaveBar({ dirty, pending, error }: { dirty: boolean; pending: boolean; error?: string }) {
  if (!dirty && !pending && !error) return null;
  return (
    <div className="home-swap sticky bottom-0 z-10 mb-5 space-y-2 rounded-[1.5rem] bg-card p-2 pl-5 shadow-float">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 text-callout text-muted-foreground">
          <span aria-hidden className="size-2 rounded-full bg-[var(--brand)]" />
          {T.unsaved}
        </span>
        <Button type="submit" loading={pending} disabled={!dirty} className="rounded-full px-5">
          {pending ? T.saving : T.save}
        </Button>
      </div>
      <FormError message={error} />
    </div>
  );
}
