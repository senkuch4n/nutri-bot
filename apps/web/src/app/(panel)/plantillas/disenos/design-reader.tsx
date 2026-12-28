"use client";

import { type ReactNode, type RefObject } from "react";
import { ChevronLeft } from "lucide-react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { BrandSurface } from "@/components/brand-surface";
import { Button, ButtonLink } from "@/components/ui";
import { MENU_COLUMN, MenuPane, type MenuPaneHandle } from "../menu-pane";
import { MenuSwap } from "../swap";
import { DesignSheet } from "./design-sheet";
import type { DesignView } from "./design-view";

const PILL = "h-11 shrink-0 rounded-full px-4 lg:h-9";

/** Lo que falta saber del diseño, en una línea. */
function aboutDesign({ state, isDefault, blank, content, editedLong }: DesignView): string {
  if (state === "archived") return "Archivado. Restauralo para volver a usarlo.";
  const use = isDefault ? "Los PDF nuevos salen con este diseño. " : "";
  if (state === "system") return `${use}No se edita: duplicalo para cambiarlo.`;
  if (blank === null) return `${use}${DESIGN_TEXT.invalidContent}`;
  if (content?.kind === "FREE") return `Lienzo libre${content.pages.length > 1 ? ` de ${content.pages.length} hojas` : ""}. Editado el ${editedLong}.`;
  return `${use}Editado el ${editedLong}.`;
}

/** El diseño elegido: su nombre y la hoja, grande. */
export function DesignReader({ ref, design, index, still, sheet, pending, menu, layer, onBack, onPreview, onDuplicate, onRestore, onDefault }: {
  ref: RefObject<MenuPaneHandle | null>;
  design: DesignView;
  /** Lugar en la lista. */
  index: number;
  /** El cambio no se ve (teléfono, con la lista adelante). */
  still: boolean;
  /** La hoja, dibujada en el servidor. */
  sheet: ReactNode;
  pending: boolean;
  menu: ReactNode;
  /** Donde queda el anterior mientras se va. */
  layer: RefObject<HTMLDivElement | null>;
  onBack: () => void;
  onPreview: () => void;
  onDuplicate: () => void;
  onRestore: () => void;
  onDefault: () => void;
}) {
  const { id, name, state, blank, free, isDefault } = design;
  const href = `/plantillas/disenos/${id}`;
  const canShow = state === "system" || blank === false;
  return (
    <MenuPane
      ref={ref}
      title={name}
      before={
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Volver a la lista" className="size-11 shrink-0 rounded-full md:hidden [&_svg]:size-[1.375rem]">
          <ChevronLeft strokeWidth={1.75} aria-hidden />
        </Button>
      }
      actions={
        <>
          {menu}
          {canShow ? (
            <Button variant="secondary" onClick={onPreview} className={PILL}>Ver PDF</Button>
          ) : null}
          {state === "system" ? (
            <Button variant="secondary" disabled={pending} onClick={onDuplicate} className={PILL}>Duplicar</Button>
          ) : state === "archived" ? (
            <Button variant="secondary" disabled={pending} onClick={onRestore} className={PILL}>Restaurar</Button>
          ) : blank !== null ? (
            // El editor necesita una pantalla grande.
            <ButtonLink href={href} variant={blank ? "primary" : "secondary"} className={`${PILL} max-lg:hidden`}>{blank ? "Diseñar" : "Editar"}</ButtonLink>
          ) : null}
        </>
      }
    >
      <MenuSwap
        id={id}
        index={index}
        layer={layer}
        pane={ref}
        still={still}
        onSwap={() => {
          if (ref.current?.scroller) ref.current.scroller.scrollTop = 0;
          ref.current?.measure();
        }}
        className={MENU_COLUMN}
      >
        <h2 data-part data-big-title id="menu-title" className="w-fit text-title-1 font-semibold [overflow-wrap:anywhere] md:text-large-title md:font-semibold">
          {name}
        </h2>
        <div data-part className="mt-1.5 flex flex-wrap items-center gap-x-3 text-body text-muted-foreground-vibrant">
          <p className="text-pretty">{aboutDesign(design)}</p>
          {state === "active" && !isDefault && !free && blank === false ? (
            <button
              type="button"
              disabled={pending}
              onClick={onDefault}
              className="touch-target relative rounded-md font-medium text-foreground underline decoration-foreground/25 underline-offset-4 transition-colors duration-hover hover:decoration-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-40"
            >
              Usar como predeterminado
            </button>
          ) : null}
        </div>
        {state === "active" && blank !== null ? <p data-part className="mt-1 text-subheadline text-muted-foreground lg:hidden">{DESIGN_TEXT.smallScreen}.</p> : null}
        <div data-part className="mt-6">
          <BrandSurface className="rounded-[1.75rem] p-5 more-contrast:border more-contrast:border-input md:p-8 min-[1200px]:p-10 [&>.brand-cloud]:opacity-60">
            <div className="relative">
              <DesignSheet className="rounded-lg shadow-[0_1px_2px_rgb(0_0_0/0.06),0_1rem_3rem_-0.75rem_rgb(0_0_0/0.22)]">{sheet}</DesignSheet>
              {blank !== false ? <EmptySheet broken={blank === null} free={free} /> : null}
            </div>
          </BrandSurface>
        </div>
      </MenuSwap>
    </MenuPane>
  );
}

/** Una hoja sin nada parece un error: dice por qué está así. */
function EmptySheet({ broken, free }: { broken: boolean; free: boolean }) {
  return (
    <div className="absolute inset-x-0 top-[34%] px-8 text-center text-black">
      <p className="text-balance text-headline">{broken ? "No pudimos leer este diseño" : "Esta hoja está en blanco"}</p>
      <p className="mt-1 text-pretty text-subheadline text-black/60">
        {broken ? "Tus otros diseños siguen igual." : free ? "Poné fotos, textos y papeles donde quieras desde el editor." : "Agregale el logo, el plan y tus textos desde el editor."}
      </p>
    </div>
  );
}
