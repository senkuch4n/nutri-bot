import type { ComponentProps } from "react";
import { cookies } from "next/headers";
import { Apple } from "lucide-react";
import { listFoods } from "@nutri-bot/db/domain";
import { BrandSurface } from "@/components/brand-surface";
import { EmptyState } from "@/components/ui";
import { requirePageContext } from "@/lib/tenant-context";
import { FoodsList } from "./foods-list";
import { SHELF_COOKIE } from "./foods-shelf";

export const dynamic = "force-dynamic";

const num = (v: { toString(): string } | null | undefined): number | null => (v == null ? null : Number(v.toString()));

/** Empieza en el último estante que se usó en este navegador. */
async function FoodsOnLastShelf({ foods }: Pick<ComponentProps<typeof FoodsList>, "foods">) {
  return <FoodsList foods={foods} shelf={(await cookies()).get(SHELF_COOKIE)?.value ?? null} />;
}

export default async function AlimentosPage() {
  const ctx = await requirePageContext();
  // HU-025: "activo" es la visibilidad para este consultorio (su preferencia sobre SARA 2).
  const foods = await listFoods(ctx, { activeOnly: false, source: "SARA2" });

  if (foods.length === 0) {
    return (
      <div className="ink-accent">
        <h1 className="mb-6 text-title-1 font-medium">Alimentos</h1>
        <BrandSurface className="home-enter rounded-[1.75rem]">
          <EmptyState
            icon={Apple}
            title="Todavía no hay alimentos SARA 2"
            description="Cargá la base SARA 2 para usarla al armar planes y plantillas."
          />
        </BrandSurface>
      </div>
    );
  }
  return (
    <FoodsOnLastShelf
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
  );
}
