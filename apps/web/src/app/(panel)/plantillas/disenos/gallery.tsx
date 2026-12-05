"use client";

// HU-032a-2 (SDD 8.1, frames 7:49, 7:333, 7:1210, 7:1696, 13:3998): galería de "Diseños de PDF".
// "Clásico" (del sistema, solo lectura) va primero. Las miniaturas llegan ya renderizadas desde el
// servidor (N11). En móvil (< 1024 px) una columna y sin "Nuevo diseño" (N7: el resto sí).
import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Copy, Eye, FolderOpen, Pencil, Star } from "lucide-react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { useConfirm } from "@/components/confirm";
import { MoreActionsMenu, type MoreAction } from "@/components/more-actions-menu";
import { usePdfPreview } from "@/components/document-designer/preview-dialog";
import { Badge, Button, Card, EmptyState, cn } from "@/components/ui";
import { notify } from "@/lib/notify";
import {
  archiveDocumentDesignAction,
  duplicateClassicAction,
  duplicateDocumentDesignAction,
  restoreDocumentDesignAction,
  setDefaultDocumentDesignAction,
  type DesignActionResult,
} from "./actions";
import { NewDesignDialog } from "./new-design-dialog";
import { RenameDesignDialog } from "./rename-design-dialog";

export type GalleryDesign = { id: string; name: string; isDefault: boolean; updatedAtLabel: string };

const VIEW_LINK =
  "inline-flex h-8 items-center rounded-full px-3 text-subheadline font-medium press-none touch-target transition-colors duration-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function DesignGallery({
  view,
  designs,
  thumbnails,
}: {
  view: "active" | "archived";
  designs: GalleryDesign[];
  /** Miniaturas renderizadas en el servidor, por id (y "classic"). */
  thumbnails: Record<string, ReactNode>;
}) {
  const router = useRouter();
  const confirm = useConfirm();
  const preview = usePdfPreview();
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function run<T>(action: () => Promise<DesignActionResult<T>>, onOk: (res: { ok: true } & T) => void) {
    startTransition(async () => {
      const res = await action();
      if (!res.ok) notify.error(res.error);
      else onOk(res);
    });
  }

  function created(id: string) {
    notify.saved("Copia creada", { action: { label: "Abrir", onClick: () => router.push(`/plantillas/disenos/${id}`) } });
  }

  async function archive(d: GalleryDesign) {
    if (d.isDefault) {
      const ok = await confirm({
        title: `¿Archivar «${d.name}»?`,
        description: DESIGN_TEXT.archiveDefault,
        confirmLabel: "Archivar",
        destructive: false,
      });
      if (!ok) return;
    }
    run(
      () => archiveDocumentDesignAction(d.id),
      () =>
        notify.saved("Diseño archivado", {
          action: { label: "Deshacer", onClick: () => run(() => restoreDocumentDesignAction(d.id), () => notify.saved("Diseño restaurado")) },
        }),
    );
  }

  function actionsFor(d: GalleryDesign): MoreAction[] {
    return [
      { key: "open", label: "Abrir", icon: <FolderOpen />, onSelect: () => router.push(`/plantillas/disenos/${d.id}`) },
      { key: "duplicate", label: "Duplicar", icon: <Copy />, onSelect: () => run(() => duplicateDocumentDesignAction(d.id), (r) => created(r.id)) },
      { key: "rename", label: "Renombrar", icon: <Pencil />, onSelect: () => setRenaming({ id: d.id, name: d.name }) },
      ...(d.isDefault
        ? []
        : [
            {
              key: "default",
              label: "Marcar como predeterminado",
              icon: <Star />,
              onSelect: () => run(() => setDefaultDocumentDesignAction(d.id), () => notify.saved(`«${d.name}» es el predeterminado`)),
            },
          ]),
      { key: "archive", label: "Archivar", icon: <Archive />, onSelect: () => archive(d) },
    ];
  }

  return (
    <div aria-busy={pending || undefined}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Estado de los diseños" className="inline-flex gap-1 rounded-full bg-secondary p-0.5">
          {(
            [
              ["active", "Activos", "/plantillas/disenos"],
              ["archived", "Archivados", "/plantillas/disenos?vista=archivados"],
            ] as const
          ).map(([value, label, href]) => (
            <Link
              key={value}
              href={href}
              aria-current={view === value ? "page" : undefined}
              className={cn(VIEW_LINK, view === value ? "bg-background font-semibold shadow-thumb" : "hover:bg-overlay-hover")}
            >
              {label}
            </Link>
          ))}
        </nav>
        {view === "active" ? <NewDesignDialog className="max-lg:hidden" /> : null}
      </div>

      {view === "archived" ? (
        designs.length === 0 ? (
          <Card>
            <EmptyState icon={Archive} title="No hay diseños archivados" description="Los diseños que archives aparecen acá y los podés restaurar." />
          </Card>
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {designs.map((d) => (
              <DesignCard
                key={d.id}
                name={d.name}
                meta={`Archivado · ${d.updatedAtLabel}`}
                thumbnail={thumbnails[d.id]}
                actions={
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    onClick={() => run(() => restoreDocumentDesignAction(d.id), () => notify.saved("Diseño restaurado"))}
                  >
                    <ArchiveRestore aria-hidden />
                    Restaurar
                  </Button>
                }
              />
            ))}
          </ul>
        )
      ) : (
        <>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <DesignCard
              name={DESIGN_TEXT.classicName}
              badges={<Badge>{DESIGN_TEXT.systemBadge}</Badge>}
              thumbnail={thumbnails.classic}
              actions={
                <>
                  <Button variant="secondary" size="sm" onClick={() => void preview.open({ system: "classic" }, DESIGN_TEXT.classicName)}>
                    <Eye aria-hidden />
                    Vista previa
                  </Button>
                  <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => duplicateClassicAction(), (r) => created(r.id))}>
                    <Copy aria-hidden />
                    Duplicar
                  </Button>
                </>
              }
            />
            {designs.map((d) => (
              <DesignCard
                key={d.id}
                name={d.name}
                href={`/plantillas/disenos/${d.id}`}
                meta={`Editado ${d.updatedAtLabel}`}
                badges={d.isDefault ? <Badge tone="success">{DESIGN_TEXT.defaultBadge}</Badge> : null}
                thumbnail={thumbnails[d.id]}
                menu={<MoreActionsMenu actions={actionsFor(d)} label={`Más opciones de ${d.name}`} />}
              />
            ))}
          </ul>
          {designs.length === 0 ? (
            <Card className="mt-6">
              <EmptyState
                title={DESIGN_TEXT.emptyGallery}
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <NewDesignDialog className="max-lg:hidden" />
                    <Button variant="secondary" disabled={pending} onClick={() => run(() => duplicateClassicAction(), (r) => created(r.id))}>
                      <Copy aria-hidden />
                      {DESIGN_TEXT.duplicateClassic}
                    </Button>
                  </div>
                }
              />
            </Card>
          ) : null}
          <p className="mt-6 text-footnote text-muted-foreground lg:hidden">{DESIGN_TEXT.smallScreen}.</p>
        </>
      )}

      <RenameDesignDialog design={renaming} onClose={() => setRenaming(null)} />
      {preview.dialog}
    </div>
  );
}

function DesignCard({
  name,
  href,
  meta,
  badges,
  thumbnail,
  actions,
  menu,
}: {
  name: string;
  href?: string;
  meta?: string;
  badges?: ReactNode;
  thumbnail: ReactNode;
  actions?: ReactNode;
  menu?: ReactNode;
}) {
  const preview = (
    <div className="flex justify-center rounded-lg bg-secondary px-4 py-5 transition-colors duration-hover">{thumbnail}</div>
  );
  return (
    <li className="flex flex-col rounded-xl bg-card p-3 shadow-card more-contrast:border more-contrast:border-input">
      {href ? (
        <Link
          href={href}
          tabIndex={-1}
          aria-hidden
          className="block rounded-lg press-none [@media(hover:hover)]:hover:[&>div]:bg-fill-hover"
        >
          {preview}
        </Link>
      ) : (
        preview
      )}
      <div className="mt-3 flex items-start gap-2 px-1">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-headline">
            {href ? (
              <Link
                href={href}
                className="rounded-sm hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {name}
              </Link>
            ) : (
              name
            )}
          </h3>
          {meta ? <p className="mt-0.5 text-footnote text-muted-foreground">{meta}</p> : null}
          {badges ? <div className="mt-1.5 flex flex-wrap gap-1.5">{badges}</div> : null}
        </div>
        {menu}
      </div>
      {actions ? <div className="mt-3 flex flex-wrap gap-2 px-1 pb-1">{actions}</div> : null}
    </li>
  );
}
