// Formulario de pago: con qué tipo y monto arranca (Inicio y Pagos) y qué muestra si el turno se canceló.
// Se renderiza a HTML estático (sin DOM), como los demás tests de componentes; el estado de React se guarda
// entre renders para poder cambiar de tipo de pago y de lista.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const harness = vi.hoisted(() => ({
  slots: [] as unknown[],
  cursor: 0,
  state: { ok: false } as { ok: boolean; error?: string; cancelled?: true },
  changeKind: (_kind: string) => {},
}));
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useActionState: () => [harness.state, () => {}, false],
  useState: (initial: unknown) => {
    const i = harness.cursor++;
    if (!(i in harness.slots)) harness.slots[i] = typeof initial === "function" ? (initial as () => unknown)() : initial;
    return [harness.slots[i], (next: unknown) => {
      harness.slots[i] = typeof next === "function" ? (next as (v: unknown) => unknown)(harness.slots[i]) : next;
    }];
  },
}));
vi.mock("./actions", () => ({ registerManualPaymentAction: vi.fn() }));
vi.mock("@/lib/notify", () => ({ notify: { saved: vi.fn() } }));
vi.mock("@/components/segmented-control", () => ({
  SegmentedControl: ({ value, onValueChange }: { value: string; onValueChange: (v: string) => void }) => {
    harness.changeKind = onValueChange;
    return <i data-kind={value} />;
  },
}));

import { ManualPaymentForm, type AppointmentOption } from "./manual-payment-form";

const base: AppointmentOption = { id: "a1", label: "Ana (TEST)", priceSnapshot: "25000", balanceAmount: "25000", depositAmount: "5000" };
const inicio: AppointmentOption = { ...base, defaultKind: "DEPOSIT" };

function render(appointments: AppointmentOption[]) {
  harness.cursor = 0;
  const html = renderToStaticMarkup(<ManualPaymentForm appointments={appointments} />);
  return {
    html,
    kind: /data-kind="(\w+)"/.exec(html)?.[1],
    amount: /name="amount"[^>]*value="([^"]*)"/.exec(html)?.[1],
    selected: /<option value="([^"]*)" selected=""/.exec(html)?.[1],
  };
}

beforeEach(() => {
  harness.slots = [];
  harness.state = { ok: false };
});

describe("desde «Registrar seña» (Inicio)", () => {
  it("abre en «Seña» con la seña cargada y «Pago completo» muestra el precio", () => {
    expect(render([inicio])).toMatchObject({ kind: "DEPOSIT", amount: "5000" });
    harness.changeKind("FULL");
    expect(render([inicio])).toMatchObject({ kind: "FULL", amount: "25000" });
    harness.changeKind("DEPOSIT");
    expect(render([inicio])).toMatchObject({ kind: "DEPOSIT", amount: "5000" });
  });

  it("si la seña no se puede calcular, el monto queda vacío", () => {
    const option = { ...inicio, depositAmount: undefined };
    expect(render([option])).toMatchObject({ kind: "DEPOSIT", amount: "" });
    harness.changeKind("FULL");
    render([option]);
    harness.changeKind("DEPOSIT");
    expect(render([option])).toMatchObject({ kind: "DEPOSIT", amount: "" });
  });
});

describe("desde Pagos (sin cambios)", () => {
  it("abre en «Pago completo»; «Seña» carga la seña, o el precio si el servicio no tiene", () => {
    expect(render([base])).toMatchObject({ kind: "FULL", amount: "25000" });
    harness.changeKind("DEPOSIT");
    expect(render([base])).toMatchObject({ kind: "DEPOSIT", amount: "5000" });
    harness.slots = [];
    const plain = { ...base, depositAmount: undefined };
    render([plain]);
    harness.changeKind("DEPOSIT");
    expect(render([plain])).toMatchObject({ kind: "DEPOSIT", amount: "25000" });
  });
});

describe("turno cancelado mientras se registraba", () => {
  const other: AppointmentOption = { id: "a2", label: "Beto (TEST)", priceSnapshot: "18000" };
  const cancelled = { ok: false, cancelled: true as const, error: "El turno está cancelado: no se registró el pago." };

  it("con la lista refrescada, pasa a un turno que sigue y su monto", () => {
    render([base, other]);
    harness.state = cancelled;
    render([other]); // ajusta la selección
    const view = render([other]);
    expect(view).toMatchObject({ selected: "a2", amount: "18000" });
    expect(view.html).toContain(cancelled.error);
  });

  it("si no queda ningún turno, el aviso se sigue viendo", () => {
    harness.state = cancelled;
    expect(render([]).html).toContain(cancelled.error);
  });
});

describe("el formulario no se reinicia después de un envío", () => {
  // Con `action={…}`, React 19 reinicia el <form> después de cada envío: el select saltaba a otro paciente.
  // El HTML estático no muestra el reinicio; esto cuida que no vuelva el `action` en el formulario.
  it("el <form> se envía con onSubmit, sin action", () => {
    const { html } = render([base]);
    expect(html).toContain("<form");
    expect(html).not.toMatch(/<form[^>]*\saction=/);
  });

  it("si el turno elegido sale de la lista (sin error todavía), pasa a otro con su propio monto", () => {
    const other: AppointmentOption = { id: "a2", label: "Beto (TEST)", priceSnapshot: "18000" };
    render([base, other]);
    render([other]); // ajusta la selección
    expect(render([other])).toMatchObject({ selected: "a2", amount: "18000" });
  });
});
