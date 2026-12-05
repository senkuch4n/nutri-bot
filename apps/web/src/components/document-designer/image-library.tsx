"use client";

// HU-032a-2 (SDD 8.1 3c, 8.3, D4/D19, Q4): imágenes propias del consultorio. Subir (botón o soltar un
// archivo), miniaturas desde /api/disenos/imagenes/<id>, agregar al diseño (clic o arrastre) y eliminar
// las que no se usan. El servidor valida de nuevo (magic bytes, 2 MB, sharp): acá solo se adelanta el
// rechazo obvio (tipo y tamaño) para no subir de gusto.
import { useRef, useState, useTransition, type PointerEventHandler } from "react";
import { useDraggable } from "@dnd-kit/core";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { DESIGN_TEXT } from "@nutri-bot/core/document-design/text";
import { deleteDocumentAssetAction, uploadDocumentAssetAction } from "@/app/(panel)/plantillas/disenos/actions";
import { useConfirm } from "@/components/confirm";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/primitives/tooltip";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/utils";
import type { CanvasAsset } from "./canvas-blocks";
import type { LibraryDragData } from "./block-library";

const ACCEPTED = ["image/png", "image/jpeg"];
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ASSETS = 30;

function looksValid(file: File): boolean {
  return ACCEPTED.includes(file.type) && file.size > 0 && file.size <= MAX_BYTES;
}

function AssetTile({
  asset,
  inUse,
  onAdd,
  onDelete,
}: {
  asset: CanvasAsset;
  inUse: boolean;
  onAdd: () => void;
  onDelete: () => void;
}) {
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `img:${asset.id}`,
    data: { kind: "image", assetId: asset.id, label: "Imagen" } satisfies LibraryDragData,
  });
  return (
    <li className="group/tile relative">
      <button
        ref={setNodeRef}
        type="button"
        onPointerDown={listeners?.onPointerDown as PointerEventHandler<HTMLButtonElement> | undefined}
        onClick={onAdd}
        aria-label={`Agregar imagen de ${asset.width} × ${asset.height} px`}
        className={cn(
          "grid aspect-square w-full cursor-grab place-items-center overflow-hidden rounded-lg bg-secondary p-1.5 press-none ring-1 ring-black/5 transition-colors duration-hover hover:bg-fill-hover active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring",
          isDragging && "opacity-40",
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- ruta autenticada del panel */}
        <img src={`/api/disenos/imagenes/${asset.id}`} alt="" draggable={false} loading="lazy" className="max-h-full max-w-full object-contain" />
      </button>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={inUse ? "No se puede eliminar: se usa en este diseño" : "Eliminar imagen"}
            aria-disabled={inUse || undefined}
            onClick={() => (inUse ? notify.error(DESIGN_TEXT.assetInUse) : onDelete())}
            className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-background/90 text-destructive shadow-card opacity-0 transition-opacity duration-hover focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring group-hover/tile:opacity-100 aria-disabled:text-tertiary [@media(hover:none)]:opacity-100"
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </TooltipTrigger>
        <TooltipContent>{inUse ? "Se usa en este diseño" : "Eliminar"}</TooltipContent>
      </Tooltip>
    </li>
  );
}

export function ImageLibrary({
  assets,
  usedIds,
  onUploaded,
  onDeleted,
  onAdd,
}: {
  assets: CanvasAsset[];
  usedIds: ReadonlySet<string>;
  onUploaded: (asset: CanvasAsset) => void;
  onDeleted: (id: string) => void;
  onAdd: (assetId: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState<"none" | "ok" | "rejected">("none");
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  function upload(file: File | undefined) {
    if (!file) return;
    if (!looksValid(file)) {
      notify.error(DESIGN_TEXT.imageInvalid);
      return;
    }
    const form = new FormData();
    form.set("file", file);
    startTransition(async () => {
      const res = await uploadDocumentAssetAction(form);
      if (!res.ok) {
        notify.error(res.error);
        return;
      }
      onUploaded(res.asset);
      notify.saved("Imagen lista. Agregala al diseño con un clic.");
    });
  }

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
    <div className="space-y-2 px-1">
      <div
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          const item = e.dataTransfer.items[0];
          setOver(item && item.kind === "file" && !ACCEPTED.includes(item.type) ? "rejected" : "ok");
        }}
        onDragLeave={() => setOver("none")}
        onDrop={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver("none");
          upload(e.dataTransfer.files[0]);
        }}
        className={cn(
          "rounded-lg border border-dashed border-input p-3 text-center transition-colors duration-hover",
          over === "ok" && "border-primary bg-primary-soft",
          over === "rejected" && "border-destructive bg-destructive-muted",
        )}
      >
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={pending || assets.length >= MAX_ASSETS}
          aria-busy={pending || undefined}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-callout font-medium text-primary press-none hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40"
        >
          {pending ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <ImagePlus className="size-4" aria-hidden />}
          {pending ? "Subiendo…" : "Subir imagen"}
        </button>
        <p className={cn("mt-1 text-footnote", over === "rejected" ? "text-destructive" : "text-muted-foreground")}>
          {over === "rejected" ? DESIGN_TEXT.imageInvalid : "PNG o JPG, hasta 2 MB. También podés soltarla acá."}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {assets.length ? (
        <ul className="grid grid-cols-3 gap-2" aria-label="Imágenes del consultorio">
          {assets.map((a) => (
            <AssetTile key={a.id} asset={a} inUse={usedIds.has(a.id)} onAdd={() => onAdd(a.id)} onDelete={() => void remove(a.id)} />
          ))}
        </ul>
      ) : null}
      <p className="px-1 text-footnote text-muted-foreground">
        {assets.length} de {MAX_ASSETS} imágenes
      </p>
    </div>
  );
}
