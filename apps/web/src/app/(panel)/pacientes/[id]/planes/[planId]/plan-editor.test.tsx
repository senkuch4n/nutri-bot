// El plan abierto y la pestaña Plan (HTML estático, sin DOM ni base): que el rediseño no pierda nada de lo que había.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Weekday } from "@nutri-bot/core";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), unstable_rethrow() {} }));
vi.mock("@/app/(panel)/weekly-menu-actions", () => ({}));
vi.mock("@/app/(panel)/recipe-picker-actions", () => ({}));
vi.mock("@/app/(panel)/food-measure-actions", () => ({}));
vi.mock("@/app/(panel)/plan-section-actions", () => ({}));
vi.mock("@/components/confirm", () => ({ useConfirm: () => async () => true }));
vi.mock("./actions", () => ({
  addPlanMealAction: async () => {}, deletePlanMealAction: async () => {}, addPlanMealItemAction: async () => {}, deletePlanMealItemAction: async () => {},
  updatePlanMetaAction: async () => ({ ok: true }), deletePlanAction: async () => {}, generatePlanPdfAction: async () => ({ ok: true }), sendPlanWhatsAppAction: async () => ({ ok: true }),
}));
vi.mock("./ai-plan-form", () => ({ AiPlanForm: () => <p>Formulario de IA</p> }));
vi.mock("../actions", () => ({ createPlanAction: async () => ({ ok: true }), applyTemplateAction: async () => ({ ok: true }) }));

import type { MealItemView, MealView } from "@/components/meals-editor";
import { TooltipProvider } from "@/components/primitives/tooltip";
import type { DaySelection } from "@/components/weekly-menu/day-selector";
import { planGlance } from "../../plan-glance";
import { PlansSection, type PlanRow } from "../../plans-section";
import { PlanEditor, type PlanEditorProps } from "./plan-editor";

const item = (id: string, foodName: string, kcal: number, weekday: Weekday | null = null): MealItemView => ({
  id, foodId: id, foodName, customLabel: null, quantityGrams: "150", notes: null,
  macros: { kcal, protein: 10, carbs: 20, fat: 3, fiber: 4 }, kcalBreakdown: null, weekday,
});
const meal = (id: string, name: string, items: MealItemView[], extra: Partial<MealView> = {}): MealView => ({
  id, name, mode: "EVERY_DAY", isOptions: false, items, ...extra,
});
const DAY = [meal("d", "Desayuno", [item("te", "Té, infusión", 100)]), meal("c", "Cena", [item("p", "Pan", 300)])];
const WEEK = [...DAY, meal("a", "Almuerzo", [item("x", "Sopa", 300, "MON"), item("y", "Pollo", 500, "WED")], { mode: "PER_DAY" })];
const TARGET = { kcal: 800, protein: 20, carbs: 80, fat: 10, sourceLabel: "Objetivo: consulta del 24/12/2026" };

const text = (markup: string) =>
  markup.replace(/<span[^>]*data-digits[^>]*>(?:<span[^>]*><span[^>]*>.<\/span><\/span>)*<\/span>/g, "").replace(/<[^>]+>/g, "|").replace(/&nbsp;|\u00a0/g, " ").replace(/\|[|\s]*/g, "|");

function html(meals: MealView[], extra: Partial<PlanEditorProps> = {}, initialDay: DaySelection = "WEEK") {
  return renderToStaticMarkup(
    <TooltipProvider>
      <PlanEditor
        plan={{ id: "pl", title: "Baja en sodio", notes: "Sin salero", status: "DRAFT", updated: "actualizado hoy" }}
        patient={{ id: "p1", name: "Bruno Cabrera", about: "33 años, 78,2 kg" }}
        meals={meals} foods={[]} measures={{}} sections={[{ id: "s", title: "Recomendaciones", body: "Usá hierbas" }]}
        target={null} targetMissingHref="/pacientes/p1/consultas/c1" initialDay={initialDay}
        pdf={{ hasPdf: false, generatedAtLabel: null, patientPhone: "x", design: { current: { name: "Verde" }, lastName: null, status: "none" } }}
        micronutrients={<p>Tabla de micronutrientes</p>} {...extra}
      />
    </TooltipProvider>,
  );
}

describe("PlanEditor", () => {
  it("está todo lo del plan: datos, comidas, PDF, WhatsApp, textos y micronutrientes", () => {
    const markup = html(DAY);
    for (const said of [
      "Bruno Cabrera, 33 años, 78,2 kg", "Baja en sodio", "Sin salero", "Borrador", "actualizado hoy", "Desayuno", "Cena", "Té, infusión", "Pan",
      "Generar ", "Enviar", "Todavía no generaste el PDF.", "Diseño: Verde", "Recomendaciones", "Usá hierbas", "Micronutrientes", "Tabla de micronutrientes",
      "Calculá el requerimiento para ver cuánto falta.", "Agregar comida",
    ]) expect(text(markup)).toContain(said);
    expect(markup).toContain('href="/pacientes/p1/consultas/c1"');
    expect(markup).toContain('href="/pacientes/p1?tab=planes"');
    expect(markup).toContain('id="meal-d"');
    expect(text(markup)).not.toContain("Formulario de IA");
  });

  it("cada alimento muestra sus macros, el −/+ y «Quitar» sin abrir nada", () => {
    const bread = { ...item("p", "Pan", 300), measure: { qty: 2, name: "rebanada", plural: "rebanadas", gramsPerUnit: 25 } };
    const markup = html([meal("d", "Desayuno", [item("te", "Té, infusión", 100), bread])]);
    expect(text(markup)).toContain("300 kcal · P 10 g · C 20 g · G 3 g · Fibra 4 g");
    expect(text(markup)).toContain("2 rebanadas");
    for (const name of ["Té, infusión", "Pan"]) expect(markup).toContain(`aria-label="Quitar ${name} de Desayuno"`);
    // Los gramos sueltos no tienen −/+: se quitan y se agregan de nuevo.
    expect(markup.match(/role="group"/g)).toHaveLength(1);
    expect(markup).not.toMatch(/aria-controls[^>]*>[^<]*Pan/);
  });

  it("con requerimiento, compara los totales y no pide calcularlo", () => {
    const markup = html(DAY, { target: TARGET, targetMissingHref: null });
    expect(markup.match(/role="meter"/g)).toHaveLength(4);
    expect(text(markup)).toContain(TARGET.sourceLabel);
    expect(text(markup)).not.toContain("Calculá el requerimiento");
  });

  it("sin nada cargado ofrece armarlo con IA y deja cargar a mano", () => {
    const said = text(html([meal("d", "Desayuno", [])]));
    expect(said).toContain("Formulario de IA");
    expect(said).toContain("Alimento");
    expect(said).toContain("Receta");
  });

  it("si cambia por día: la semana, y cada día con lo suyo y su copia", () => {
    expect(text(html(WEEK))).toContain("Pollo");
    const monday = text(html(WEEK, {}, "MON"));
    expect(monday).toContain("Sopa");
    expect(monday).not.toContain("Pollo");
    expect(monday).toContain("Copiar este día a…");
    expect(monday).toContain("Ver la semana");
  });

  it("con un PDF generado se puede descargar; sin PDF, no", () => {
    const design = { current: null, lastName: null, status: "none" as const };
    expect(text(html(DAY, { pdf: { hasPdf: true, generatedAtLabel: "24/12", patientPhone: "x", design } }))).toContain("Descargar");
    expect(text(html(DAY))).not.toContain("Descargar");
  });

  it("avisa que el diseño del PDF cambió", () => {
    const design = { current: { name: "Verde" }, lastName: "Clásico", status: "designChanged" as const };
    expect(html(DAY, { pdf: { hasPdf: true, generatedAtLabel: "24/12", patientPhone: "x", design } })).toContain('role="status"');
  });
});

describe("PlansSection", () => {
  const row = (id: string, status: PlanRow["status"]): PlanRow => ({ id, title: `Plan ${id}`, status, updatedLabel: "actualizado hoy", consultationLabel: null, notes: "Sin salero", glance: planGlance({ id, title: "x" }, DAY) });
  const section = (plans: PlanRow[], main: string | null) =>
    renderToStaticMarkup(<PlansSection patientId="p1" plans={plans} templates={[]} mainId={main} />);

  it("el principal se lee en la nube y el resto queda en la lista", () => {
    const markup = section([row("a", "ARCHIVED"), row("b", "DRAFT")], "b");
    for (const said of ["Plan b", "Borrador", "Sin salero", "400", "Té", "Pan", "Plan a", "Archivado", "Nuevo plan"]) expect(text(markup)).toContain(said);
    expect(markup).toContain('href="/pacientes/p1/planes/a"');
    expect(markup).toContain('href="/pacientes/p1/planes/b"');
  });

  it("solo archivados: todos en la lista; sin planes, se puede crear", () => {
    expect(section([row("a", "ARCHIVED")], null)).toContain('href="/pacientes/p1/planes/a"');
    expect(text(section([], null))).toContain("Nuevo plan");
  });
});
