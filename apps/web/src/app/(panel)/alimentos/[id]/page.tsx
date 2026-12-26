import type { CSSProperties } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { formatKcalOneDecimal, atwaterKcal, kcalDiffersFromAtwater, readFoodNutrients } from "@nutri-bot/core";
import { getFood, getFoodUsage, listFoodMeasures } from "@nutri-bot/db/domain";
import { Alert, Card } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { FoodMeasuresCard } from "@/components/food-measures/food-measures-card";
import { foodGroupLabel } from "@/lib/food-groups";
import { requirePageContext } from "@/lib/tenant-context";
import { FoodFacts } from "../food-facts";
import { FoodMainNutrientsCard, FoodMoreNutrients, foodPanelClass } from "../food-nutrients";
import { OwnFoodForm } from "../own-food-form";
import { applyAtwaterKcalAction, setFoodActiveAction, updateOwnFoodAction } from "../actions";

export const dynamic = "force-dynamic";

const num = (v: { toString(): string } | null): number | null => (v === null ? null : Number(v.toString()));
const str = (v: { toString(): string } | null): string => (v === null ? "" : v.toString());
const oneDecimal = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

function usageText(u: { plans: number; templates: number }): string {
  const plans = `${u.plans} ${u.plans === 1 ? "plan" : "planes"}`;
  const templates = `${u.templates} ${u.templates === 1 ? "plantilla" : "plantillas"}`;
  return `Lo usan ${plans} y ${templates}`;
}

export default async function AlimentoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // HU-025: un propio de otro consultorio → notFound(), igual que uno inexistente.
  const ctx = await requirePageContext();
  const [food, usage, measures] = await Promise.all([getFood(ctx, id), getFoodUsage(ctx, id), listFoodMeasures(ctx, id)]);
  if (!food) notFound();

  const isSara = food.source === "SARA2";
  const nutrients = readFoodNutrients(food.nutrients);
  const macros = {
    protein: Number(food.proteinPer100.toString()),
    carbs: Number(food.carbsPer100.toString()),
    fat: Number(food.fatPer100.toString()),
    alcohol: num(food.alcoholPer100),
  };
  const kcalPer100 = Number(food.kcalPer100.toString());
  const kcalDiffers = !isSara && kcalDiffersFromAtwater(kcalPer100, macros);
  const atwater = atwaterKcal(macros);
  const inUse = usage.plans + usage.templates > 0;

  const toggleActive = async () => {
    "use server";
    await setFoodActiveAction(food.id, !food.active);
  };
  const origin = isSara
    ? "Dato oficial de SARA 2 (Ministerio de Salud, 2022): no se puede editar."
    : ["Alimento propio", food.reference].filter(Boolean).join(" · ");

  return (
    <div className="ink-accent">
      <Link
        href={isSara ? `/alimentos?alimento=${food.id}` : "/alimentos"}
        className="-ml-1 mb-3 inline-flex min-h-11 items-center gap-0.5 rounded-md pr-2 text-callout text-[var(--brand)] press-none pressed:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
      >
        <ChevronLeft className="size-4" strokeWidth={2} aria-hidden />
        Alimentos
      </Link>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          <p className="text-callout text-muted-foreground">{foodGroupLabel(food.group)}</p>
          <h1 className="mt-0.5 text-balance text-title-1 font-medium">{food.name}</h1>
          <p className="mt-1.5 text-subheadline text-muted-foreground">
            {origin}
            {inUse ? ` ${usageText(usage)}.` : null}
          </p>
        </div>
        <form action={toggleActive}>
          <SubmitButton
            variant="secondary"
            className="rounded-full"
            pendingLabel={food.active ? "Desactivando…" : "Activando…"}
          >
            {food.active ? "Desactivar" : "Activar"}
          </SubmitButton>
        </form>
      </header>

      <div className="mb-6 max-w-3xl space-y-3 empty:hidden">
        {kcalDiffers ? (
          <Alert
            tone="warning"
            title={`Las kcal cargadas (${oneDecimal.format(kcalPer100)}) no coinciden con el cálculo por macros (${oneDecimal.format(atwater)})`}
          >
            <p>
              Se cargaron a mano antes de que el sistema las calculara. Si las cambiás, cambian los totales de los planes
              que usan este alimento.
            </p>
            <form action={applyAtwaterKcalAction.bind(null, food.id)} className="mt-3">
              <SubmitButton variant="secondary" size="sm" pendingLabel="Aplicando…">
                Usar {formatKcalOneDecimal(atwater)}
              </SubmitButton>
            </form>
          </Alert>
        ) : null}
        {!isSara && food.groupAutoAssigned ? (
          <Alert tone="info">Revisá el grupo: se asignó automáticamente al pasar a los grupos de SARA 2.</Alert>
        ) : null}
        {food.active ? null : (
          <Alert tone="info">Este alimento está inactivo: no aparece al armar planes ni plantillas.</Alert>
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <section aria-label="Energía" className={`home-enter p-6 sm:p-8 ${foodPanelClass}`}>
          <FoodFacts
            breakdown
            kcalPublished={nutrients?.kcalPublicada ?? null}
            food={{
              id: food.id,
              kcalPer100,
              proteinPer100: macros.protein,
              carbsPer100: macros.carbs,
              fatPer100: macros.fat,
              alcoholPer100: macros.alcohol,
              fiberPer100: num(food.fiberPer100),
              sodiumMgPer100: num(food.sodiumMgPer100),
            }}
          />
        </section>
        <div className="home-enter space-y-6" style={{ "--i": 1 } as CSSProperties}>
          {/* HU-018d: medidas caseras (editable también en SARA 2). */}
          <FoodMeasuresCard
            food={{ id: food.id, name: food.name, kcalPer100 }}
            measures={measures}
            isSara={isSara}
            unitHint={food.unitHint}
            className={foodPanelClass}
          />
          <FoodMainNutrientsCard
            n={{
              ...macros,
              saturatedFat: num(food.saturatedFatPer100),
              fiber: num(food.fiberPer100),
              addedSugar: num(food.addedSugarPer100),
              sodiumMg: num(food.sodiumMgPer100),
              cholesterolMg: num(food.cholesterolMgPer100),
            }}
          />
        </div>
      </div>

      {nutrients ? (
        <div className="mt-6">
          <FoodMoreNutrients nutrients={nutrients} />
        </div>
      ) : null}

      {isSara ? null : (
        <Card title="Editar alimento" className={`mt-6 max-w-3xl ${foodPanelClass}`}>
          <OwnFoodForm
            action={updateOwnFoodAction.bind(null, food.id)}
            submitLabel="Guardar cambios"
            usage={usage}
            defaults={{
              name: food.name,
              group: food.group,
              reference: food.reference ?? "",
              proteinPer100: str(food.proteinPer100),
              carbsPer100: str(food.carbsPer100),
              fatPer100: str(food.fatPer100),
              fiberPer100: str(food.fiberPer100),
              alcoholPer100: str(food.alcoholPer100),
              sodiumMgPer100: str(food.sodiumMgPer100),
              addedSugarPer100: str(food.addedSugarPer100),
              saturatedFatPer100: str(food.saturatedFatPer100),
              cholesterolMgPer100: str(food.cholesterolMgPer100),
            }}
          />
        </Card>
      )}
    </div>
  );
}
