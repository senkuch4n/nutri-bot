// La pestaña Plan (HTML estático): cuál va en la nube y qué se ve de los demás sin entrar.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./new-plan", () => ({ NewPlan: () => null }));

import { PlansSection, type PlanRow } from "./plans-section";

const plan = (id: string, kcal: number | null, over: Partial<PlanRow> = {}): PlanRow => ({
  id, title: `Plan ${id}`, status: "DRAFT", updatedLabel: "actualizado hoy", consultationLabel: null, notes: null,
  glance: {
    kcal, unit: "kcal por día", macros: null,
    columns: [{ key: "d", label: "Desayuno", kcal: null, foods: kcal === null ? [] : [`Comida de ${id}`] }],
  },
  ...over,
});
const html = (plans: PlanRow[], mainId: string | null) =>
  renderToStaticMarkup(<PlansSection patientId="p" plans={plans} mainId={mainId} templates={null} />);

describe("PlansSection", () => {
  it("los otros planes muestran sus kcal y se despliegan cerrados, con lo que se come y cómo abrirlos", () => {
    const markup = html([plan("a", 1254), plan("b", 1800)], "a");
    const others = markup.slice(markup.indexOf('aria-label="Otros planes"'));
    expect(others).not.toContain("Plan a");
    expect(others.match(/aria-expanded="false"/g)).toHaveLength(1);
    expect(others).toContain("1.800");
    expect(others).toContain("Comida de b");
    expect(others).toContain('href="/pacientes/p/planes/b"');
  });

  it("sin alimentos no inventa kcal, y sin plan principal van todos en la lista", () => {
    const markup = html([plan("a", null, { status: "ARCHIVED" })], null);
    expect(markup).toContain("Sin kcal");
    expect(markup).not.toContain("brand-surface");
    expect(markup.match(/aria-expanded/g)).toHaveLength(1);
  });
});
