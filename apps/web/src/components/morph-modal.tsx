"use client";

import type { CSSProperties, ReactNode } from "react";
import { MorphDialog, MorphDialogContent, MorphDialogTitle } from "@/components/primitives/morph-dialog";
import { cn } from "@/components/ui";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";

/**
 * Modal que nace de lo que se tocó y vuelve ahí al cerrarse. El alto es fijo: ni buscar ni pasar de una opción a otra lo mueven. En el
 * teléfono va arriba, y se achica con el teclado abierto.
 */
export function MorphModal({ open, onClose, origin, title, titleId, onOpenAutoFocus, className, children }: {
  open: boolean;
  onClose: () => void;
  origin: HTMLElement | null;
  title: string;
  /** El mismo `data-morph-id` del origen: el título viaja desde ahí. */
  titleId?: string;
  onOpenAutoFocus?: (content: HTMLElement) => void;
  /** Ancho y alto (`--tall`). */
  className: string;
  children: ReactNode;
}) {
  const keyboard = useKeyboardInset(open);
  return (
    <MorphDialog open={open} onOpenChange={(next) => !next && onClose()} origin={origin} lift cascade>
      <MorphDialogContent
        aria-describedby={undefined}
        data-morph-modal
        closeSide="left"
        onPointerDownOutside={(event) => {
          // «Deshacer», del aviso, no es tocar afuera.
          const { target } = event.detail.originalEvent;
          if (target instanceof Element && target.closest("[data-sonner-toaster]")) event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          const content = event.currentTarget;
          if (!onOpenAutoFocus || !(content instanceof HTMLElement)) return;
          event.preventDefault();
          onOpenAutoFocus(content);
        }}
        onEscapeKeyDown={(event) => {
          // Con la lista de alimentos abierta, Escape la cierra a ella.
          const field = document.activeElement;
          if (field?.getAttribute("role") === "combobox" && field.getAttribute("aria-expanded") === "true") event.preventDefault();
        }}
        style={{ "--keyboard": `${keyboard}px` } as CSSProperties}
        className={cn(
          "ink-accent max-md:self-start max-md:[&_[data-morph-scroll-body]]:p-4",
          "max-md:[&_[data-morph-scroll-body]>button:last-child]:left-4 max-md:[&_[data-morph-scroll-body]>button:last-child]:top-4",
          className,
        )}
      >
        <div className="flex h-[min(var(--tall),calc(85dvh-3rem))] flex-col max-md:h-[min(var(--tall),calc(85dvh-2rem-var(--keyboard)))]">
          <MorphDialogTitle className="relative z-[1] flex min-h-10 shrink-0 items-center pl-14 text-lg font-semibold leading-6">
            <span data-morph-id={titleId} className="min-w-0 [overflow-wrap:anywhere]">{title}</span>
          </MorphDialogTitle>
          {children}
        </div>
      </MorphDialogContent>
    </MorphDialog>
  );
}
