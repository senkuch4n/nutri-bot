"use client";

// HU-032a-2 (SDD 8.1 3c, 8.3, D4/D19, Q4): imágenes propias del consultorio. Subir (botón, o soltar un archivo en el
// panel o en la hoja), miniaturas desde /api/disenos/imagenes/<id>, agregar al diseño (toque o arrastre) y eliminar las
// que no se usan. El servidor valida de nuevo (magic bytes, 2 MB, sharp): acá solo se adelanta el rechazo obvio.
import { useRef, useTransition } from "react";
import { useDraggable } from "@dnd-kit/core";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { deleteDocumentAssetAction, uploadDocumentAssetAction } from "@/app/(panel)/plantillas/disenos/actions";
import { useConfirm } from "@/components/confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/primitives/tooltip";
import { Button } from "@/components/ui";
import { prepareImage } from "@/lib/free-design/prepare-image";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import type { LibraryDragData } from "./block-library";
import type { CanvasAsset } from "./canvas-blocks";

const ACCEPTED = ["image/png", "image/jpeg"];
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ASSETS = 30;

function looksValid(file: File): boolean {
  return ACCEPTED.includes(file.type) && file.size > 0 && file.size <= MAX_BYTES;
}

/** Sube una imagen y avisa cuando está lista para poner en la hoja. */
export function useImageUpload(count: number, onUploaded: (asset: CanvasAsset) => void) {
  const [uploading, startTransition] = useTransition();
  function upload(file: File | undefined) {
    if (!file || uploading) return;
    if (count >= MAX_ASSETS) {
      notify.error(`Llegaste a las ${MAX_ASSETS} imágenes. Eliminá una para subir otra.`);
      return;
    }
    startTransition(async () => {
      try {
        const ready = await prepareImage(file);
        if (!looksValid(ready)) {
          notify.error(DESIGN_TEXT.imageInvalid);
          return;
        }
        const form = new FormData();
        form.set("file", ready);
        const res = await uploadDocumentAssetAction(form);
        if (res.ok) onUploaded(res.asset);
        else notify.error(res.error);
      } catch {
        notify.error("No se pudo subir la imagen. Probá de nuevo.");
      }
    });
  }
  return { upload, uploading };
}

function AssetTile({ asset, inUse, onAdd, onDelete }: { asset: CanvasAsset; inUse: boolean; onAdd: () => void; onDelete: () => void }) {
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: `img:${asset.id}`, data: { kind: "image", assetId: asset.id } satisfies LibraryDragData });
  return (
    <li className="group/tile relative">
      <button
        ref={setNodeRef}
        type="button"
        {...listeners}
        onClick={onAdd}
        aria-label={`Agregar imagen de ${asset.width} × ${asset.height} px`}
        className={cn(
          "grid aspect-square w-full cursor-grab place-items-center overflow-hidden rounded-2xl bg-foreground/[0.04] p-2 press-none transition-colors duration-hover hover:bg-foreground/[0.08] active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
          isDragging && "opacity-40",
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel */}
        <img src={`/api/disenos/imagenes/${asset.id}`} alt="" draggable={false} loading="lazy" className="max-h-full max-w-full rounded-lg object-contain" />
      </button>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={inUse ? "No se puede eliminar: se usa en este diseño" : "Eliminar imagen"}
            aria-disabled={inUse || undefined}
            onClick={() => (inUse ? notify.error(DESIGN_TEXT.assetInUse) : onDelete())}
            className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full bg-background/90 text-destructive opacity-0 shadow-card transition-opacity duration-hover focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring group-hover/tile:opacity-100 aria-disabled:text-tertiary [@media(hover:none)]:opacity-100"
          >
            <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent>{inUse ? "Se usa en este diseño" : "Eliminar"}</TooltipContent>
      </Tooltip>
    </li>
  );
}

export function ImageLibrary({ assets, usedIds, uploading, onUpload, onDeleted, onAdd }: {
  assets: CanvasAsset[];
  usedIds: ReadonlySet<string>;
  uploading: boolean;
  onUpload: (file: File | undefined) => void;
  onDeleted: (id: string) => void;
  onAdd: (assetId: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [, startTransition] = useTransition();
  const confirm = useConfirm();

  async function remove(id: string) {
    const ok = await confirm({
      title: "¿Eliminar la imagen?",
      description: "Se borra de las imágenes del consultorio. No se puede deshacer.",
      confirmLabel: "Eliminar",
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await deleteDocumentAssetAction(id);
      if (!res.ok) {
        notify.error(res.error);
        return;
      }
      onDeleted(id);
    });
  }

  return (
    <div className="space-y-4 px-5 pb-10 pt-4">
      <Button type="button" variant="secondary" className="w-full" disabled={uploading || assets.length >= MAX_ASSETS} aria-busy={uploading || undefined} onClick={() => inputRef.current?.click()}>
        {uploading ? <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden /> : <ImagePlus aria-hidden />}
        {uploading ? "Subiendo…" : "Subir imagen"}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          onUpload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {assets.length ? (
        <ul className="grid grid-cols-2 gap-2" aria-label="Imágenes del consultorio">
          {assets.map((a) => (
            <AssetTile key={a.id} asset={a} inUse={usedIds.has(a.id)} onAdd={() => onAdd(a.id)} onDelete={() => void remove(a.id)} />
          ))}
        </ul>
      ) : null}
      <p className="text-footnote text-muted-foreground">
        Un recorte en PNG se ve sin fondo. También podés soltar el archivo en la hoja.
        {assets.length ? ` Tenés ${assets.length} de ${MAX_ASSETS}.` : ""}
      </p>
    </div>
  );
}
