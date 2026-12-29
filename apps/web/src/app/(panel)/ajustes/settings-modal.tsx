"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SETTINGS_TEXT as T } from "@nutri-bot/core";
import { useConfirm } from "@/components/confirm";
import { MorphDialog, MorphDialogContent, MorphDialogTitle } from "@/components/primitives/morph-dialog";
import { modalNavKeyframes, nextModalHistoryDepth } from "@/lib/modal-history";
import { MORPH_LIFT_CLOSE_MS } from "@/lib/morph";
import { getSettingsOrigin, isSettingsModalPath, setSettingsOrigin } from "@/lib/settings-route";
import { SettingsDirtyProvider, useDirtySections } from "./settings-ui";

/** Detrás del modal está el Inicio puesto por `default.tsx`: no hay una pantalla anterior a la que volver. */
let overHome = false;

export function SettingsOverHome() {
  useLayoutEffect(() => {
    overHome = true;
    return () => {
      overHome = false;
    };
  }, []);
  return null;
}

/**
 * Ajustes en un modal que crece desde el botón de la barra. Cerrar vuelve a la pantalla de antes, tal como estaba; si
 * se llegó directo, va al Inicio. Con cambios sin guardar, pregunta.
 */
export function SettingsModal({ children }: { children: ReactNode }) {
  return (
    <SettingsDirtyProvider>
      <SettingsDialog>{children}</SettingsDialog>
    </SettingsDirtyProvider>
  );
}

function SettingsDialog({ children }: { children: ReactNode }) {
  const router = useRouter();
  const confirm = useConfirm();
  const pathname = usePathname();
  const dirty = useDirtySections();
  // Al ir a otra pantalla desde adentro, Next deja este slot montado: lo que manda es la ruta.
  const here = isSettingsModalPath(pathname);
  const [wasHere, setWasHere] = useState(here);
  const [closing, setClosing] = useState(false);
  const [origin, setOrigin] = useState(getSettingsOrigin);
  if (here !== wasHere) {
    setWasHere(here);
    setClosing(false);
    if (here) setOrigin(getSettingsOrigin());
  }

  // Pasos dados adentro (Ajustes → Conectar WhatsApp…): la ✕ los deshace todos. Un cambio de ruta tras un `popstate`
  // es el Atrás del navegador; cualquier otro, una entrada nueva.
  const depth = useRef(1);
  const lastPath = useRef(pathname);
  const popping = useRef(false);
  const screenRef = useRef<HTMLDivElement>(null);
  const backTimer = useRef<number | null>(null);
  const asking = useRef(false);

  useEffect(() => {
    const onPop = () => {
      popping.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (backTimer.current !== null) window.clearTimeout(backTimer.current);
      setSettingsOrigin(null);
    };
  }, []);

  useLayoutEffect(() => {
    const from = lastPath.current;
    if (pathname === from) return;
    lastPath.current = pathname;
    const kind = popping.current ? "pop" : "push";
    popping.current = false;
    if (!isSettingsModalPath(pathname)) return;
    if (!isSettingsModalPath(from)) {
      depth.current = 1;
      return;
    }
    depth.current = nextModalHistoryDepth(depth.current, kind);
    const screen = screenRef.current;
    if (!screen) return;
    screen.closest("[data-morph-scroll-body]")?.scrollTo({ top: 0 });
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    screen.animate(modalNavKeyframes(kind), { duration: 360, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [pathname]);

  async function close() {
    if (closing || asking.current) return;
    if (dirty.size > 0) {
      asking.current = true;
      const ok = await confirm({
        title: T.closeUnsavedTitle,
        description: T.closeUnsavedDescription,
        confirmLabel: T.closeUnsavedConfirm,
        cancelLabel: T.closeUnsavedCancel,
      });
      asking.current = false;
      if (!ok) return;
    }
    setClosing(true);
    backTimer.current = window.setTimeout(() => {
      if (overHome) router.push("/resumen", { scroll: false });
      else window.history.go(-depth.current);
    }, MORPH_LIFT_CLOSE_MS);
  }

  return (
    <MorphDialog
      open={here && !closing}
      origin={origin}
      lift
      cascade
      onOpenChange={(next) => {
        if (!next) void close();
      }}
    >
      {/* Alto fijo: el modal no cambia de tamaño al pasar de una sección a otra; lo que no entra se scrollea. */}
      <MorphDialogContent
        closeStays
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        className="ink-accent h-[min(85dvh,46rem)] w-[min(100%,60rem)] bg-[#fbfafc] [&_[data-morph-scroll-body]]:h-[min(85dvh,46rem)] [&_[data-morph-scroll-body]]:[scrollbar-color:rgb(0_0_0/0.2)_transparent] [&_[data-morph-scroll-body]]:[scrollbar-width:thin]"
      >
        <MorphDialogTitle className="sr-only">{T.back}</MorphDialogTitle>
        <div ref={screenRef}>{children}</div>
      </MorphDialogContent>
    </MorphDialog>
  );
}
