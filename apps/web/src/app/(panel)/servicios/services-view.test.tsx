import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./service-form", () => ({ ServiceSheet: () => null }));
vi.mock("./actions", () => ({ toggleServiceAction: vi.fn() }));

import { ServicesView, type ServiceView } from "./services-view";

function view(id: string, name: string, active: boolean, steps: ServiceView["steps"]): ServiceView {
  return {
    priceLabel: "$ 10.000",
    steps,
    service: {
      id,
      name,
      description: null,
      price: "10000",
      durationMin: 30,
      color: "#db2777",
      active,
      requiresDeposit: false,
      depositKind: null,
      depositValue: null,
      prepInstructions: null,
      prepLeadHours: null,
      asksReason: false,
      reminders: [],
    },
  };
}

const STEPS = [
  { when: "Al reservar", what: "Pide motivo", messages: ["Contame el *motivo*"] },
  { when: "24 h antes", what: "Recuerda el turno", messages: ["Tenés turno *mañana*"] },
];
const render = (services: ServiceView[]) =>
  renderToStaticMarkup(<ServicesView services={services} currency="ARS" mercadoPagoReady />);

const detail = (html: string) => /<section[\s\S]*<\/section>/.exec(html)?.[0] ?? "";

describe("ServicesView", () => {
  it("arranca con el primer servicio activo elegido y muestra su recorrido hasta el turno", () => {
    const html = render([view("p", "Pausada", false, STEPS), view("a", "Antropometría", true, STEPS), view("b", "Control", true, [])]);
    expect(html).toContain("Activos (2)");
    expect(html).toContain("Pausados (1)");
    const panel = detail(html);
    expect(panel).toContain('aria-label="Antropometría"');
    expect(panel).toContain("$ 10.000");
    const order = ["Pide motivo", "Recuerda el turno", "El turno<", "30 min"].map((t) => panel.indexOf(t));
    expect(order).toEqual([...order].sort((x, y) => x - y));
    expect(order).not.toContain(-1);
  });

  it("abajo va la conversación completa en orden, con las negritas de WhatsApp", () => {
    const panel = detail(render([view("a", "Antropometría", true, STEPS)]));
    expect(panel).toContain("Lo que recibe tu paciente");
    expect(panel).toMatch(/Contame el <strong[^>]*>motivo<\/strong>[\s\S]*Tenés turno <strong[^>]*>mañana<\/strong>/);
  });

  it("sin pasos del bot queda solo el turno, y lo dice", () => {
    const panel = detail(render([view("a", "Antropometría", true, [])]));
    expect(panel.match(/<li/g)).toHaveLength(1);
    expect(panel).toContain("El bot agenda el turno y no manda avisos.");
  });

  it("el buscador y las filas de una línea aparecen con más de 8 servicios", () => {
    const many = (n: number) => render(Array.from({ length: n }, (_, i) => view(`s${i}`, `Servicio ${i}`, true, [])));
    expect(many(8)).not.toContain('type="search"');
    expect(many(8)).toContain("$ 10.000 · 30 min");
    expect(many(9)).toContain('type="search"');
    expect(many(9)).not.toContain("$ 10.000 · 30 min");
  });

  it("con todo pausado lo avisa, y el elegido se puede editar y volver a ofrecer", () => {
    const html = render([view("a", "Antropometría", false, STEPS)]);
    expect(html).toContain("Ningún servicio activo: el bot no ofrece turnos.");
    expect(html).toContain('aria-label="Editar Antropometría"');
    expect(html).toMatch(/<button[^>]*role="switch"[^>]*aria-checked="false"[^>]*aria-label="Lo ofrece el bot: Antropometría"/);
  });
});
