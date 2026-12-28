"use client";

import { useId, type RefObject } from "react";
import { ChevronLeft } from "lucide-react";
import { readEnergy, type AtwaterPartKey } from "@nutri-bot/core";
import { BrandSurface } from "@/components/brand-surface";
import { Label } from "@/components/primitives/label";
import { Switch } from "@/components/primitives/switch";
import { Button, ButtonLink, cn } from "@/components/ui";
import { foodGroupShortLabel } from "@/lib/food-groups";
import { MENU_COLUMN, MenuPane, type MenuPaneHandle } from "../plantillas/menu-pane";
import { MenuSwap } from "../plantillas/swap";
import { kcalText, nameParts, otherForms, upTo1, whole, type FoodItem } from "./food-item";
import { PortionStepper, type Portion } from "./portion-control";

const TITLE = "food-title";
const MACROS: readonly { key: AtwaterPartKey; label: string }[] = [
  { key: "protein", label: "Proteínas" },
  { key: "carbs", label: "Carbohidratos" },
  { key: "fat", label: "Grasas" },
  { key: "alcohol", label: "Alcohol" },
];

/** El alimento elegido. Al pasar a otro cambia de foco como los menús de Plantillas (MenuSwap). */
export function FoodReader({ ref, food, foods, shelf, index, still, active, portion, onToggle, onPick, onBack, layer }: {
  ref: RefObject<MenuPaneHandle | null>;
  food: FoodItem;
  /** Todos, para ofrecer las otras formas de este. */
  foods: readonly FoodItem[];
  shelf: string;
  /** Lugar en la lista: dice hacia qué lado se avanza. */
  index: number;
  /** El cambio no se ve (teléfono, con la lista adelante). */
  still: boolean;
  active: boolean;
  /** Es de la pantalla: se conserva al pasar de un alimento a otro. */
  portion: Portion;
  onToggle: (food: FoodItem, active: boolean) => void;
  onPick: (id: string) => void;
  onBack: () => void;
  layer: RefObject<HTMLDivElement | null>;
}) {
  const switchId = useId();

  function toTop() {
    const pane = ref.current;
    if (pane?.scroller) pane.scroller.scrollTop = 0;
    // El nombre de la barra ya es el nuevo: el anterior se va en su copia (MenuSwap) y este se apaga sin mostrarse.
    const name = pane?.bar?.querySelector<HTMLElement>("[data-bar-title]");
    if (!pane || !name) return;
    name.style.transition = "none";
    pane.measure();
    void name.offsetWidth;
    name.style.transition = "";
  }

  return (
    <MenuPane
      ref={ref}
      title={food.name}
      titleId={TITLE}
      before={
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Volver a la lista" className="size-11 shrink-0 rounded-full md:hidden [&_svg]:size-[1.375rem]">
          <ChevronLeft strokeWidth={1.75} aria-hidden />
        </Button>
      }
      actions={
        <div className="pointer-events-auto flex min-h-11 shrink-0 items-center gap-3 px-2" title="Aparece al armar planes y plantillas">
          <Label htmlFor={switchId} className="cursor-pointer whitespace-nowrap text-callout font-normal">
            En tus planes
          </Label>
          <Switch id={switchId} tone="brand" checked={active} onCheckedChange={(next) => onToggle(food, next)} aria-label={`En tus planes: ${food.name}`} />
        </div>
      }
    >
      <MenuSwap id={food.id} index={index} layer={layer} pane={ref} still={still} onSwap={toTop} className={MENU_COLUMN}>
        <FoodPage food={food} foods={foods} shelf={shelf} portion={portion} onPick={onPick} />
      </MenuSwap>
    </MenuPane>
  );
}

function FoodPage({ food, foods, shelf, portion, onPick }: { food: FoodItem; foods: readonly FoodItem[]; shelf: string; portion: Portion; onPick: (id: string) => void }) {
  const scale = portion.grams / 100;
  const grams = { protein: food.proteinPer100, carbs: food.carbsPer100, fat: food.fatPer100, alcohol: food.alcoholPer100 ?? 0 };
  const { text, percent, main } = readEnergy(grams);
  const others = otherForms(foods, food);
  const kcal = kcalText(food.kcalPer100 * scale);
  const portionText = `${upTo1.format(portion.grams)} g`;
  return (
    <>
      <header data-part>
        <p className="text-callout text-muted-foreground">
          {shelf} · {foodGroupShortLabel(food.group)}
        </p>
        <h2
          id={TITLE}
          data-big-title
          className={cn("mt-1 w-fit text-balance font-semibold [overflow-wrap:anywhere]", food.name.length > 42 ? "text-title-2 font-semibold" : "text-title-1 font-semibold md:text-large-title md:font-semibold")}
        >
          {food.name}
        </h2>
      </header>

      <div data-part className="food-energy mt-5">
        {/* La nube crece con la cantidad. */}
        <BrandSurface swell={1 + portion.fill * 0.5} className="food-card rounded-[1.75rem] more-contrast:border more-contrast:border-input">
          <div className="food-total">
            <PortionStepper portion={portion} />
            <p>
              <strong className={cn(kcal.length > 4 && "food-kcal-long")}>{kcal}</strong> <span>kcal en {portionText}</span>
            </p>
          </div>
          <div className="food-made">
            <p>{text}</p>
            <dl>
              {MACROS.filter(({ key }) => key !== "alcohol" || grams.alcohol > 0).map(({ key, label }) => (
                <div key={key} data-main={main.includes(key) ? "" : undefined}>
                  <dt>{label}</dt> <dd>{percent[key]} %</dd>{" "}
                  <dd>
                    {upTo1.format(grams[key] * scale)} <small>g</small>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </BrandSurface>
      </div>

      <dl data-part className="food-lines mt-6">
        <Fact label="Fibra" per100={food.fiberPer100} scale={scale} unit="g" />
        <Fact label="Sodio" per100={food.sodiumMgPer100} scale={scale} unit="mg" />
      </dl>

      {others.length > 0 ? (
        <section data-part aria-labelledby="food-others" className="mt-8">
          <h3 id="food-others" className="mb-2 text-body font-semibold">
            Otras formas de {nameParts(food.name).head.toLowerCase()}
          </h3>
          <div className="food-lines">
            {others.map(({ food: other, label }) => (
              <button key={other.id} type="button" onClick={() => onPick(other.id)}>
                <span>{label}</span> <span>{kcalText(other.kcalPer100 * scale)} kcal</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <footer data-part className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="text-footnote text-muted-foreground">SARA 2, Ministerio de Salud (2022). Valores para {portionText}.</p>
        <ButtonLink href={`/alimentos/${food.id}`} variant="secondary" className="h-11 shrink-0 rounded-full px-4 lg:h-9">
          Ver ficha completa
        </ButtonLink>
      </footer>
    </>
  );
}

/** null = la tabla no lo informa: no es un 0. */
function Fact({ label, per100, scale, unit }: { label: string; per100: number | null; scale: number; unit: "g" | "mg" }) {
  return (
    <div>
      <dt>{label}</dt>{" "}
      <dd className={cn(per100 === null && "text-muted-foreground")}>
        {per100 === null ? "Sin dato" : `${(unit === "mg" ? whole : upTo1).format(per100 * scale)} ${unit}`}
      </dd>
    </div>
  );
}
