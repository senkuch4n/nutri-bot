"use client";

import { hasAlcohol, type Macros, type PlanMeasure } from "@nutri-bot/core";
import { NumericText } from "@/components/numeric-text";
import { cn } from "@/components/ui";

const integer = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });

/** De qué está hecho el día: los gramos se ven cambiar mientras se edita. */
export function MacrosLine({ of, className }: {
  of: ({ macros: Pick<Macros, "protein" | "carbs" | "fat"> | null } & Partial<Pick<PlanMeasure, "alcohol" | "shares">>) | null | undefined;
  className?: string;
}) {
  if (!of?.macros) return null;
  const { macros, alcohol = 0, shares = null } = of;
  const parts = [
    { label: "Proteínas", grams: macros.protein },
    { label: "Carbohidratos", grams: macros.carbs },
    { label: "Grasas", grams: macros.fat },
    ...(hasAlcohol({ shares }) ? [{ label: "Alcohol", grams: alcohol }] : []),
  ];
  return (
    <dl data-tool className={cn("flex flex-wrap gap-x-3.5 gap-y-0.5 text-subheadline tabular-nums text-muted-foreground", className)}>
      {parts.map(({ label, grams }) => (
        <div key={label} className="flex gap-1 whitespace-nowrap">
          <dt>{label}</dt>
          <dd className="text-foreground">
            <NumericText value={grams} text={integer.format(grams)}><span className="whitespace-pre"> g</span></NumericText>
          </dd>
        </div>
      ))}
    </dl>
  );
}
