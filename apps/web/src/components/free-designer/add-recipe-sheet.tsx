"use client";

// Una receta del recetario para el lienzo: se elige de la lista, se ve cómo queda la ficha y entra como textos sueltos
// (lib/free-design/recipe-sheet.ts).
import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronRight } from "lucide-react";
import { EMPTY_RECIPE_FILTERS, RECIPE_PICKER_TEXT, filterRecipes } from "@nutri-bot/core";
import { FREE_PAGE, type FreePage } from "@nutri-bot/core/document-design";
import { loadDesignRecipeAction, type DesignRecipe } from "@/app/(panel)/plantillas/disenos/actions";
import { DesignSheet } from "@/app/(panel)/plantillas/disenos/design-sheet";
import { getRecipePreviewAction } from "@/app/(panel)/recipe-picker-actions";
import { BrandSurface } from "@/components/brand-surface";
import { MorphModal } from "@/components/morph-modal";
import { Skeleton } from "@/components/primitives/skeleton";
import { usePickerRecipes } from "@/components/recipe-picker/use-picker-recipes";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { Button, Input } from "@/components/ui";
import type { SheetPhoto, SheetRecipe } from "@/lib/free-design/recipe-sheet";
import { recipePhotoUrl, type RecipeCardView } from "@/lib/recipe-view";
import { cn } from "@/lib/utils";
import { FreeStaticPage } from "./free-page";

const T = RECIPE_PICKER_TEXT;
const LINK = "font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-current";

export type RecipeSheets = {
  /** Las hojas como entrarían ahora, sin poner nada. */
  draw: (recipe: SheetRecipe, photo: SheetPhoto | null) => Promise<FreePage[]>;
  /** Devuelve false si no pudo ponerla. */
  add: (recipe: DesignRecipe) => Promise<boolean>;
};

export function AddRecipeSheet({ className, sheets }: { className: string; sheets: RecipeSheets }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Al cerrar, el contenido queda como estaba mientras se va: que se cerró se sabe acá.
  const isOpen = useRef(false);
  const show = (next: boolean) => {
    isOpen.current = next;
    setOpen(next);
  };
  return (
    <>
      <button ref={button} type="button" aria-haspopup="dialog" onClick={() => show(true)} className={cn(className, "flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left")}>
        <span className="min-w-0 flex-1">
          <span className="block text-body font-medium"><span data-morph-id="recetas">Elegir una receta</span></span>
          <span className="block text-subheadline text-muted-foreground">Entra con su foto y sus textos</span>
        </span>
        <ChevronRight aria-hidden strokeWidth={1.75} className="size-4 shrink-0 text-muted-foreground" />
      </button>
      <MorphModal open={open} onClose={() => show(false)} origin={button.current} title="Elegir una receta" titleId="recetas" className="w-[min(100%,34rem)] [--tall:38rem]">
        <Recipes open={open} isOpen={isOpen} sheets={sheets} onDone={() => show(false)} />
      </MorphModal>
    </>
  );
}

function Recipes({ open, isOpen, sheets, onDone }: { open: boolean; isOpen: RefObject<boolean>; sheets: RecipeSheets; onDone: () => void }) {
  const recipes = usePickerRecipes(open);
  const [query, setQuery] = useState("");
  /** La receta que se está mirando, y la fila de la que nace. Se conserva al cerrar, para volver a ella. */
  const [seen, setSeen] = useState<{ card: RecipeCardView; row: HTMLElement } | null>(null);
  const [reading, setReading] = useState(false);
  /** Cuál se mira ahora: si se cerró o se cambió mientras cargaba, esa no entra. */
  const current = useRef<string | null>(null);
  const read = (next: typeof seen) => {
    current.current = next?.card.id ?? null;
    if (next) setSeen(next);
    setReading(next !== null);
  };
  const list = useRef<HTMLDivElement>(null);
  const searched = useDeferredValue(query);
  const found = useMemo(() => filterRecipes(recipes.cards ?? [], { ...EMPTY_RECIPE_FILTERS, query: searched }), [recipes.cards, searched]);
  const withPhotos = recipes.cards?.some(({ photoUrl }) => photoUrl) ?? false;

  if (recipes.cards?.length === 0 && recipes.status === "ready") {
    return (
      <p className="pt-4 text-body text-muted-foreground">
        {T.emptyCatalog} <Link href="/recetas" className={LINK}>{T.goToRecipes}</Link>
      </p>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col pt-4">
      <Input
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          if (list.current) list.current.scrollTop = 0;
        }}
        type="search"
        autoComplete="off"
        spellCheck={false}
        aria-label={T.searchLabel}
        placeholder="Nombre o ingrediente"
        className="shrink-0 [&::-webkit-search-cancel-button]:hidden"
      />
      <p role="status" className="sr-only">{searched.trim() ? `${found.length} recetas` : ""}</p>
      <div ref={list} className="recipe-choices -mx-2.5 mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {recipes.cards === null ? (
          recipes.status === "error" ? (
            <p role="alert" className="flex items-center justify-between gap-3 px-2.5 py-2 text-body text-muted-foreground">
              {T.loadError}
              <Button type="button" variant="ghost" onClick={recipes.retry} className="rounded-full">{T.retry}</Button>
            </p>
          ) : (
            <div aria-hidden className="space-y-6 px-2.5 py-4">
              {["w-44", "w-56", "w-40", "w-48"].map((width) => <Skeleton key={width} className={cn("h-4 bg-fill-hover", width)} />)}
            </div>
          )
        ) : found.length === 0 ? (
          <p className="px-2.5 py-3 text-body text-muted-foreground">{T.noResultsQuery.replace("{query}", searched.trim())}</p>
        ) : (
          <ul>
            {found.map((card) => (
              <li key={card.id}>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    // Safari no enfoca un botón al tocarlo, y al cerrar el foco vuelve ahí.
                    event.currentTarget.focus({ preventScroll: true });
                    read({ card, row: event.currentTarget });
                  }}
                  className="press-none flex min-h-12 w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-overlay-hover pressed:bg-overlay-pressed focus-visible:-outline-offset-2"
                >
                  {withPhotos ? <RecipePhoto photoUrl={card.photoUrl} type={card.type} alt="" sizes="48px" className="size-12 w-12 shrink-0 rounded-lg [&_svg]:size-5" /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block text-body leading-5 [overflow-wrap:anywhere]"><span data-morph-id="name">{card.name}</span></span>
                    {card.portionHousehold ? <span className="block text-subheadline text-muted-foreground">{card.portionHousehold}</span> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <MorphModal open={reading} onClose={() => read(null)} origin={seen?.row ?? null} title={seen?.card.name ?? ""} titleId="name" className="w-[min(100%,36rem)] [--tall:48rem]">
        {seen ? (
          <Preview
            key={seen.card.id}
            id={seen.card.id}
            name={seen.card.name}
            sheets={sheets}
            stillHere={() => isOpen.current && current.current === seen.card.id}
            onDone={() => {
              read(null);
              onDone();
            }}
          />
        ) : null}
      </MorphModal>
    </div>
  );
}

const PHOTO: Pick<SheetPhoto, "id"> = { id: "foto" };
/** La foto del recetario, solo para mirar: recién se copia a las imágenes del consultorio al poner la receta. */
async function lookAt(url: string): Promise<SheetPhoto | null> {
  const image = new Image();
  image.src = url;
  return image.decode().then(() => ({ ...PHOTO, width: image.naturalWidth, height: image.naturalHeight }), () => null);
}

/** La ficha como va a quedar, y ponerla. */
function Preview({ id, name, sheets, stillHere, onDone }: { id: string; name: string; sheets: RecipeSheets; stillHere: () => boolean; onDone: () => void }) {
  const [drawn, setDrawn] = useState<{ pages: FreePage[]; photo: string } | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const draw = useRef(sheets.draw);

  useEffect(() => {
    let gone = false;
    (async () => {
      const res = await getRecipePreviewAction(id);
      if (!res.ok) return gone || setError(res.error);
      const photo = res.recipe.photo ? recipePhotoUrl(res.recipe.photo.id, "panel", "full") : "";
      const pages = await draw.current({ ...res.recipe, photoCredit: res.recipe.photo?.credit ?? null }, photo ? await lookAt(photo) : null);
      if (!gone) setDrawn({ pages, photo });
    })().catch(() => gone || setError(T.previewLoadError));
    return () => void (gone = true);
  }, [id]);

  async function add() {
    if (adding) return;
    setAdding(true);
    setError(null);
    try {
      const res = await loadDesignRecipeAction(id);
      if (!stillHere()) return;
      if (!res.ok) setError(res.error);
      else if (await sheets.add(res.recipe)) onDone();
    } catch {
      setError("No se pudo traer la receta. Probá de nuevo.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <>
      <BrandSurface className="mt-3 flex min-h-0 flex-1 flex-col rounded-2xl">
        <div tabIndex={0} role="group" aria-label={`Así queda ${name}`} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain rounded-2xl p-5 focus-visible:-outline-offset-2">
          {drawn ? (
            drawn.pages.map((page) => (
              <div key={page.id} className="animate-fade-in">
                <p className="sr-only whitespace-pre-line">{page.elements.map((el) => (el.type === "text" ? el.text : "")).filter(Boolean).join("\n")}</p>
                <DesignSheet className="shadow-lg"><FreeStaticPage page={page} src={() => drawn.photo} /></DesignSheet>
              </div>
            ))
          ) : error ? null : (
            <Skeleton aria-hidden className="w-full rounded-none bg-white/60" style={{ aspectRatio: `${FREE_PAGE.width} / ${FREE_PAGE.height}` }} />
          )}
        </div>
      </BrandSurface>
      <div className="flex shrink-0 items-center gap-3 pt-3">
        <p role="alert" className="min-w-0 flex-1 text-subheadline text-destructive">{error}</p>
        <Button type="button" loading={adding} disabled={!drawn} onClick={() => void add()} className="rounded-full px-4">
          {adding ? "Poniendo…" : "Poner en el lienzo"}
        </Button>
      </div>
    </>
  );
}
