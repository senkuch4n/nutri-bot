"use client";

// Una receta del recetario para el lienzo: se elige de la lista y entra como textos sueltos (lib/free-design/recipe-sheet.ts).
import Link from "next/link";
import { useDeferredValue, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronRight, LoaderCircle } from "lucide-react";
import { EMPTY_RECIPE_FILTERS, RECIPE_PICKER_TEXT, filterRecipes } from "@nutri-bot/core";
import { loadDesignRecipeAction, type DesignRecipe } from "@/app/(panel)/plantillas/disenos/actions";
import { MorphModal } from "@/components/morph-modal";
import { Skeleton } from "@/components/primitives/skeleton";
import { usePickerRecipes } from "@/components/recipe-picker/use-picker-recipes";
import { RecipePhoto } from "@/components/recipes/recipe-photo";
import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils";

const T = RECIPE_PICKER_TEXT;
const LINK = "font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-current";

/** `onPick` arma la ficha. Devuelve false si no pudo: la lista queda abierta. */
export function AddRecipeSheet({ className, onPick }: { className: string; onPick: (recipe: DesignRecipe) => Promise<boolean> }) {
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
        <Recipes open={open} isOpen={isOpen} onPick={onPick} onDone={() => show(false)} />
      </MorphModal>
    </>
  );
}

function Recipes({ open, isOpen, onPick, onDone }: { open: boolean; isOpen: RefObject<boolean>; onPick: (recipe: DesignRecipe) => Promise<boolean>; onDone: () => void }) {
  const recipes = usePickerRecipes(open);
  const [query, setQuery] = useState("");
  const [picking, setPicking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const searched = useDeferredValue(query);
  const found = useMemo(() => filterRecipes(recipes.cards ?? [], { ...EMPTY_RECIPE_FILTERS, query: searched }), [recipes.cards, searched]);
  const withPhotos = recipes.cards?.some(({ photoUrl }) => photoUrl) ?? false;

  async function pick(id: string) {
    if (picking) return;
    setPicking(id);
    setError(null);
    try {
      const res = await loadDesignRecipeAction(id);
      // Si se cerró mientras cargaba, la receta no entra.
      if (!isOpen.current) return;
      if (!res.ok) setError(res.error);
      else if (await onPick(res.recipe)) onDone();
    } catch {
      setError("No se pudo traer la receta. Probá de nuevo.");
    } finally {
      setPicking(null);
    }
  }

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
      {error ? <p role="alert" className="pt-3 text-subheadline text-destructive">{error}</p> : null}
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
                  aria-busy={picking === card.id || undefined}
                  aria-disabled={picking !== null || undefined}
                  onClick={() => void pick(card.id)}
                  className={cn(
                    "press-none flex min-h-12 w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-opacity duration-hover hover:bg-overlay-hover pressed:bg-overlay-pressed focus-visible:-outline-offset-2",
                    picking !== null && picking !== card.id && "opacity-50",
                  )}
                >
                  {withPhotos ? <RecipePhoto photoUrl={card.photoUrl} type={card.type} alt="" sizes="48px" className="size-12 w-12 shrink-0 rounded-lg [&_svg]:size-5" /> : null}
                  <span className="min-w-0 flex-1">
                    <span className="block text-body leading-5 [overflow-wrap:anywhere]">{card.name}</span>
                    {card.portionHousehold ? <span className="block text-subheadline text-muted-foreground">{card.portionHousehold}</span> : null}
                  </span>
                  {picking === card.id ? <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-muted-foreground" /> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
