"use client";

import { useSyncExternalStore } from "react";
import type { SaveState } from "@/app/(panel)/plantillas/save-tracker";
import { cn } from "@/components/ui";
import { useMenuOwner } from "./menu-owner";

const TEXT: Record<SaveState, string> = { idle: "", saving: "Guardando…", saved: "Guardado", failed: "No se guardó" };
const idle = (): SaveState => "idle";

/** Si lo último que se cambió ya está guardado. Lo que falló lo explican su campo o su aviso. */
export function SaveNote() {
  const { saves, id: menu } = useMenuOwner();
  const state = useSyncExternalStore(saves.subscribe, () => saves.status(menu), idle);
  return (
    <p role="status" className={cn("shrink-0 text-subheadline text-muted-foreground-vibrant", state === "failed" && "font-medium text-destructive")}>
      {state === "idle" ? null : <span key={state} className={cn("inline-block save-note", state === "saving" && "save-note-late")}>{TEXT[state]}</span>}
    </p>
  );
}
