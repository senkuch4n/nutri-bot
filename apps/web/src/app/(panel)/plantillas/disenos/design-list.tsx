"use client";

import { Fragment, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { SelectionGlide } from "@/components/selection-glide";
import { cn } from "@/components/ui";
import type { DesignState, DesignView } from "./design-view";

export const designRowId = (id: string) => `diseno-${id}`;

const TITLES: Record<DesignState, string> = { active: "Tus diseños", system: "Del sistema", archived: "Archivados" };

/** Lo que hay que saber antes de abrirlo. */
export function designAbout({ isDefault, blank, free, state }: DesignView): string | null {
  if (isDefault) return DESIGN_TEXT.defaultBadge;
  if (state === "archived") return null;
  return blank === null ? DESIGN_TEXT.invalidContent : free ? "Lienzo libre" : blank ? "En blanco" : null;
}

/** Los diseños, escritos como la lista de Menús: una sola parada del teclado, y la nube de marca detrás del elegido. */
export function DesignList({ designs, current, onPick, onKeyDown, listRef }: {
  designs: readonly DesignView[];
  current: string;
  onPick: (id: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  listRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="Diseños de PDF"
      aria-activedescendant={designRowId(current)}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className="group/list relative isolate mx-1 pb-6 pt-1 outline-none md:mx-3"
    >
      <SelectionGlide
        active={current}
        order={designs.map((design) => `${design.id}:${designAbout(design)}`).join()}
        className="rounded-2xl max-md:hidden [&_.brand-cloud]:opacity-75 [&_.brand-surface]:more-contrast:border [&_.brand-surface]:more-contrast:border-input"
      />
      {designs.map((design, i) => {
        const { id, name, state, edited } = design;
        const selected = id === current;
        const about = designAbout(design);
        return (
          <Fragment key={id}>
            {designs[i - 1]?.state !== state ? (
              <p role="presentation" className="flex items-baseline justify-between px-3 pb-1 pt-4 text-subheadline text-muted-foreground md:px-4">
                <span>{TITLES[state]}</span>
                {state === "active" ? <span aria-hidden>editado</span> : null}
              </p>
            ) : null}
            <div
              id={designRowId(id)}
              data-glide={id}
              role="option"
              aria-selected={selected}
              onClick={() => onPick(id)}
              style={{ "--i": i } as CSSProperties}
              className={cn(
                "menu-row press-sm grid cursor-default select-none grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 rounded-2xl px-3 py-3 max-md:pressed:bg-overlay-pressed md:px-4 md:py-2.5",
                selected
                  ? "md:group-focus-visible/list:outline md:group-focus-visible/list:outline-2 md:group-focus-visible/list:-outline-offset-2 md:group-focus-visible/list:outline-ring"
                  : "md:hover:bg-overlay-hover md:pressed:bg-overlay-pressed",
              )}
            >
              <span className="min-w-0">
                <span className="block text-balance text-body font-medium [overflow-wrap:anywhere]">{name}</span>
                {about ? <span className={cn("block text-subheadline text-muted-foreground", selected && "md:text-foreground/80")}>{about}</span> : null}
                {state === "archived" ? <span className="sr-only">Archivado</span> : null}
              </span>
              {edited && state === "active" ? (
                <span className={cn("text-right text-subheadline tabular-nums text-muted-foreground transition-colors duration-200", selected && "md:text-foreground/80")}>
                  <span className="sr-only">Editado el </span>
                  {edited}
                </span>
              ) : null}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
