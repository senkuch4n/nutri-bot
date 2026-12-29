"use client";

import { useCallback, useEffect, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { Archive, Copy, Pencil } from "lucide-react";
import { CLASSIC_DESIGN_ID } from "@nutri-bot/core/document-design";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { useConfirm } from "@/components/confirm";
import { usePdfPreview } from "@/components/document-designer/preview-dialog";
import { EdgeBlur, EdgeFoot, useEdgeBlur } from "@/components/edge-blur";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { notify } from "@/lib/notify";
import { useMediaQuery } from "@/lib/use-media-query";
import { Insist } from "../insist";
import { stepTo } from "../library";
import type { MenuPaneHandle } from "../menu-pane";
import { PlantillasTabs } from "../plantillas-tabs";
import { usePush } from "../use-push";
import {
  archiveDocumentDesignAction,
  duplicateClassicAction,
  duplicateDocumentDesignAction,
  restoreDocumentDesignAction,
  setDefaultDocumentDesignAction,
  type DesignActionResult,
} from "./actions";
import { DesignList, designRowId } from "./design-list";
import { DesignReader } from "./design-reader";
import type { DesignView } from "./design-view";
import { NewDesignDialog } from "./new-design-dialog";
import { RenameDesignDialog } from "./rename-design-dialog";
import { useOpenDesign } from "./use-open-design";
import "../templates.css";

/**
 * Plantillas › Diseños de PDF: la misma pantalla que Menús. La lista y, al lado, la hoja del elegido; en el teléfono, uno por vez.
 * `sheets`: la primera hoja de cada diseño, por id, dibujada en el servidor.
 */
export function DesignsView({ designs, sheets }: { designs: readonly DesignView[]; sheets: Record<string, ReactNode> }) {
  const { id: picked, alreadyMoved, pick, browse, close } = useOpenDesign();
  const slim = useMediaQuery("(max-width: 767px)");
  const confirm = useConfirm();
  const preview = usePdfPreview();
  const [pending, startTransition] = useTransition();
  const [renaming, setRenaming] = useState<HTMLElement | null>(null);

  const has = (id: string | null) => designs.some((design) => design.id === id);
  const isOpen = has(picked);
  // Sin ninguno en la dirección, el que se usa. En el teléfono, el que se está yendo sigue siendo el mismo.
  const [shown, setShown] = useState(picked);
  const next = isOpen ? picked : slim && has(shown) ? shown : designs.find(({ isDefault }) => isDefault)!.id;
  if (next !== shown) setShown(next);
  const index = designs.findIndex(({ id }) => id === next);
  const design = designs[index]!;
  const { id: current } = design;

  const sideRef = useRef<HTMLElement>(null);
  const listScroller = useRef<HTMLDivElement>(null);
  const header = useRef<HTMLElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const readerRef = useRef<HTMLElement>(null);
  const pane = useRef<MenuPaneHandle>(null);
  const layer = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLSpanElement>(null);
  useEdgeBlur(listScroller, header, foot);
  usePush(isOpen, { slim, instant: alreadyMoved, list: sideRef, reader: readerRef });

  // La entrada de las filas es una sola vez (templates.css).
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setIntro(false), 1000);
    return () => clearTimeout(timer);
  }, []);
  // En el teléfono el foco va a lo que quedó adelante.
  const wasOpen = useRef(isOpen);
  useEffect(() => {
    if (wasOpen.current === isOpen) return;
    wasOpen.current = isOpen;
    if (slim) (isOpen ? readerRef.current?.querySelector<HTMLElement>("[data-scroller]") : listRef.current)?.focus({ preventScroll: true });
  }, [isOpen, slim]);

  /** Trae la fila a la vista, sin que quede debajo del encabezado ni en el difuminado. */
  const reveal = useCallback((id: string) => {
    const [box, row] = [listScroller.current, document.getElementById(designRowId(id))];
    if (!box || !row || !header.current) return;
    const { top, bottom } = row.getBoundingClientRect();
    const view = box.getBoundingClientRect();
    const above = view.top + header.current.offsetHeight + 34 - top;
    const below = bottom + 52 - view.bottom;
    if (above > 0) box.scrollTop -= above;
    else if (below > 0) box.scrollTop += below;
  }, []);
  // También cuando cambia de grupo: uno recién archivado pasa al final.
  useEffect(() => reveal(current), [current, index, reveal]);

  function onListKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (slim) pick(current);
      else readerRef.current?.querySelector<HTMLElement>("[data-scroller]")?.focus({ preventScroll: true });
      return;
    }
    const to = stepTo(designs.map(({ id }) => id), current, event.key);
    if (to === null) return;
    event.preventDefault();
    if (to === current) return;
    // En el teléfono, elegir es abrir: las flechas de un teclado externo solo recorren.
    if (slim) setShown(to);
    else browse(to);
  }

  function onReaderKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (slim) close();
    else listRef.current?.focus({ preventScroll: true });
  }

  function run<R>(action: () => Promise<DesignActionResult<R>>, onOk: (res: { ok: true } & R) => void) {
    startTransition(async () => {
      const res = await action().catch(() => ({ ok: false as const, error: "No pudimos completar la acción. Probá de nuevo." }));
      if (res.ok) onOk(res);
      else notify.error(res.error);
    });
  }
  const duplicate = () =>
    run(
      () => (current === CLASSIC_DESIGN_ID ? duplicateClassicAction() : duplicateDocumentDesignAction(current)),
      ({ id }) => {
        notify.saved("Copia creada");
        pick(id);
      },
    );
  const restore = (id: string) => run(() => restoreDocumentDesignAction(id), () => notify.saved("Diseño restaurado"));
  async function archive() {
    const { id, name, isDefault } = design;
    if (isDefault && !(await confirm({ title: `¿Archivar «${name}»?`, description: DESIGN_TEXT.archiveDefault, confirmLabel: "Archivar", destructive: false }))) return;
    run(() => archiveDocumentDesignAction(id), () => notify.saved("Diseño archivado", { action: { label: "Deshacer", onClick: () => restore(id) } }));
  }

  return (
    <div className="menus-screen ink-accent" data-open={isOpen} data-intro={intro || undefined} aria-busy={pending || undefined}>
      <section ref={sideRef} aria-label="Lista de diseños" inert={slim && isOpen} className="menus-list min-w-0 md:relative md:border-r md:border-border">
        <div ref={listScroller} className="flex h-full flex-col overflow-y-auto overscroll-contain">
          <header ref={header} className="sticky top-0 z-[2] shrink-0 px-4 pb-1 pt-3 md:px-7 md:pt-[1.125rem]">
            <EdgeBlur />
            <div className="flex min-h-11 items-center justify-between gap-3 lg:min-h-9">
              <h1 className="sr-only">Plantillas</h1>
              <PlantillasTabs active="disenos" />
              <NewDesignDialog classic={sheets[CLASSIC_DESIGN_ID]} className="max-lg:hidden" />
            </div>
          </header>
          <DesignList designs={designs} current={current} onPick={pick} onKeyDown={onListKey} listRef={listRef} />
        </div>
        <EdgeFoot ref={foot} />
      </section>
      <article ref={readerRef} aria-labelledby="menu-title" onKeyDown={onReaderKey} className="menu-reader relative min-w-0 overflow-clip">
        <DesignReader
          ref={pane}
          design={design}
          index={index}
          still={slim && !isOpen}
          sheet={sheets[current]}
          pending={pending}
          layer={layer}
          onBack={close}
          onPreview={() => void preview.open(design.content ? { content: design.content } : { system: "classic" }, design.name)}
          onDuplicate={duplicate}
          onRestore={() => restore(current)}
          onDefault={() => run(() => setDefaultDocumentDesignAction(current), () => notify.saved(`«${design.name}» es el predeterminado`))}
          menu={
            design.state === "active" ? (
              <span ref={more} className="pointer-events-auto">
                <MoreActionsMenu
                  label={`Más opciones de ${design.name}`}
                  className="rounded-full"
                  actions={[
                    { key: "duplicate", label: "Duplicar", icon: <Copy />, onSelect: duplicate },
                    { key: "rename", label: "Renombrar", icon: <Pencil />, onSelect: () => setRenaming(more.current?.querySelector("button") ?? null) },
                    { key: "archive", label: "Archivar", icon: <Archive />, onSelect: archive },
                  ]}
                />
              </span>
            ) : null
          }
        />
        <div ref={layer} className="pointer-events-none absolute inset-0 z-[1] overflow-clip" />
      </article>
      <RenameDesignDialog design={design} origin={renaming} onClose={() => setRenaming(null)} />
      {preview.dialog}
      <Insist active={pending} />
    </div>
  );
}
