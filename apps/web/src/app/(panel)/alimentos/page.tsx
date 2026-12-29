import { Apple } from "lucide-react";
import { listFoods } from "@nutri-bot/db/domain";
import { BrandSurface } from "@/components/brand-surface";
import { EmptyState } from "@/components/ui";
import { requirePageContext } from "@/lib/tenant-context";
import { FoodsList } from "./foods-list";

export const dynamic = "force-dynamic";

const num = (v: { toString(): string } | null | undefined): number | null => (v == null ? null : Number(v.toString()));

export default async function AlimentosPage() {
  const ctx = await requirePageContext();
  // HU-025: "activo" es la visibilidad para este consultorio (su preferencia sobre SARA 2).
  const foods = await listFoods(ctx, { activeOnly: false, source: "SARA2" });

  return (
    // Como Servicios: desde lg la pantalla mide lo que el workspace, scrollea la lista y el elegido queda a la vista.
    <div className="ink-accent lg:flex lg:h-[calc(100dvh-5.25rem)] lg:min-h-[44rem] lg:flex-col">
      <header className="mb-6">
        <h1 className="text-title-1 font-medium">Alimentos</h1>
        <p className="mt-1 text-subheadline text-muted-foreground">
          Base oficial SARA 2 (Ministerio de Salud, 2022), con valores cada 100 g.
        </p>
      </header>

      {foods.length === 0 ? (
        <BrandSurface className="home-enter rounded-[1.75rem]">
          <EmptyState
            icon={Apple}
            title="Todavía no hay alimentos SARA 2"
            description="Cargá la base SARA 2 para usarla al armar planes y plantillas."
          />
        </BrandSurface>
      ) : (
        <FoodsList
          foods={foods.map((f) => ({
            id: f.id,
            name: f.name,
            group: f.group,
            source: f.source,
            kcalPer100: Number(f.kcalPer100),
            proteinPer100: Number(f.proteinPer100),
            carbsPer100: Number(f.carbsPer100),
            fatPer100: Number(f.fatPer100),
            alcoholPer100: num(f.alcoholPer100),
            fiberPer100: num(f.fiberPer100),
            sodiumMgPer100: num(f.sodiumMgPer100),
            active: f.active,
          }))}
        />
      )}
    </div>
  );
}
