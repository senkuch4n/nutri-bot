import { findFoods } from "@nutri-bot/core";
import { Button } from "@/components/ui";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { whole, type FoodItem } from "./food-row";
import { isFiltering, type View } from "./foods-view";

/** No hay nada para mostrar: qué se buscó, y cómo seguir. */
export function NoFoods({
  view,
  items,
  isActive,
  onClear,
  onSeeActive,
  onSeeInactive,
}: {
  view: View;
  items: readonly FoodItem[];
  isActive: (food: FoodItem) => boolean;
  onClear: () => void;
  onSeeActive: () => void;
  onSeeInactive: () => void;
}) {
  const query = view.query.trim();
  const where = `${view.inactive ? " fuera de tus planes" : ""}${view.group ? ` en ${foodGroupShortLabel(view.group)}` : ""}`;
  // Lo que se busca puede estar entre los que no se usan.
  const others = query && !view.inactive ? findFoods(items.filter((f) => !isActive(f)), { ...view, group: "" }).length : 0;
  return (
    <div className="px-4 py-16 text-center text-muted-foreground">
      <p className="text-pretty">{query ? `No hay alimentos con «${query}»${where}.` : `No hay alimentos${where}.`}</p>
      {others > 0 ? (
        <p>{others === 1 ? "Hay 1" : `Hay ${whole.format(others)}`} fuera de tus planes.</p>
      ) : query ? (
        <p>Probá con una palabra más corta.</p>
      ) : null}
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {isFiltering(view) ? (
          <Button type="button" variant="secondary" className="rounded-full max-lg:h-11" onClick={onClear}>
            {view.group ? "Limpiar filtros" : "Borrar búsqueda"}
          </Button>
        ) : (
          <Button type="button" variant="secondary" className="rounded-full max-lg:h-11" onClick={onSeeActive}>
            Ver los que usás
          </Button>
        )}
        {others > 0 ? (
          <Button type="button" variant="secondary" className="rounded-full max-lg:h-11" onClick={onSeeInactive}>
            Ver fuera de tus planes
          </Button>
        ) : null}
      </div>
    </div>
  );
}
