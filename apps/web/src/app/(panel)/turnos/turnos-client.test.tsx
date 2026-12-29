import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/turnos",
  useSearchParams: () => new URLSearchParams(search),
}));
vi.mock("@/lib/deferred-delete", () => ({ usePendingDeletions: () => new Set() }));
vi.mock("../appointment-cancel", () => ({ appointmentCancelKey: (id: string) => id, useScheduleAppointmentCancel: () => vi.fn() }));
vi.mock("../new-appointment-modal", () => ({ NewAppointmentModal: () => null }));
vi.mock("./appointment-detail-dialog", () => ({ AppointmentDetailDialog: () => null }));

import type { TurnosAppointment } from "./data";
import { TurnosClient } from "./turnos-client";

function turno(id: string, name: string, start: string, extra: Partial<TurnosAppointment> = {}): TurnosAppointment {
  return {
    id,
    startsAt: `${start}:00-03:00`,
    endsAt: `${start}:30-03:00`,
    status: "CONFIRMED",
    cancelledBy: null,
    cancelReason: null,
    reason: null,
    price: 15000,
    priceSnapshot: "15000",
    approvedAmounts: [],
    depositAmount: null,
    googleSynced: false,
    service: { id: "s", name: "Control mensual" },
    patient: { id: `p-${id}`, name, phone: "5493515550000", whatsappJid: "5493515550000@s.whatsapp.net", archived: false },
    consultation: null,
    ...extra,
  };
}

const COMPLETED = turno("a", "Ana Prueba", "2026-12-21T09:00", { status: "COMPLETED", approvedAmounts: [15000], reason: "Ajustar el plan" });
const UPCOMING = [turno("b", "Pedro Prueba", "2026-12-24T14:00"), turno("c", "Sofía Prueba", "2026-12-24T15:00")];
const UNCLOSED = turno("d", "Tomás Prueba", "2026-12-24T09:30");

const render = (appointments: TurnosAppointment[]) =>
  renderToStaticMarkup(
    <TurnosClient
      appointments={appointments}
      month="2026-12"
      currentMonth="2026-12"
      nowISO="2026-12-24T13:00:00-03:00"
      tz="America/Argentina/Buenos_Aires"
      currency="ARS"
      todayKey="2026-12-24"
      services={[]}
      filterServices={[]}
    />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
const pressed = (html: string) => text(/<button[^>]*aria-pressed="true".*?<\/button>/.exec(html)?.[0] ?? "");

describe("TurnosClient", () => {
  beforeEach(() => {
    search = "";
  });

  it("shows each day once, with the service, note, price and payment of every appointment", () => {
    const html = render([COMPLETED, ...UPCOMING]);
    expect(html.match(/Jueves, 24 de diciembre/g)).toHaveLength(1);
    expect(html).toContain("Lunes, 21 de diciembre");
    expect(html).toContain("Control mensual · Ajustar el plan");
    expect(html).toContain("Pago completado");
    expect(html).toContain("Sin pagos registrados");
    expect(pressed(html)).toBe("|Total|3|");
  });

  it("filters by the status in the URL without changing the totals of the cards", () => {
    search = "estado=completados";
    const html = render([COMPLETED, ...UPCOMING]);
    expect(html).toContain("Ana Prueba");
    expect(html).not.toContain("Pedro Prueba");
    expect(pressed(html)).toBe("|Completados|1|");
    expect(text(html)).toContain("|Total|3|");
  });

  it("offers «Sin cerrar» only when there is something to close", () => {
    expect(text(render(UPCOMING))).not.toContain("Sin cerrar");
    expect(text(render([UNCLOSED, ...UPCOMING]))).toContain("|Sin cerrar|1|");
  });

  it("opens a busy month on today's page, keeping the totals of the whole month", () => {
    const past = Array.from({ length: 25 }, (_, i) =>
      turno(`old-${i}`, `Pasado ${i}`, `2026-12-${String(1 + Math.floor(i / 5)).padStart(2, "0")}T1${i % 5}:00`, { status: "COMPLETED" }),
    );
    const html = render([...past, ...UPCOMING]);
    expect(html).toContain("Pedro Prueba");
    expect(html).not.toContain("Pasado 0<");
    expect(html).toMatch(/aria-current="page"[^>]*>2</);
    expect(pressed(html)).toBe("|Total|27|");
  });

  it("tells an empty month apart from filters without matches", () => {
    expect(render([])).toContain("No hay turnos en diciembre");
    search = "q=nadie";
    expect(render(UPCOMING)).toContain("Ningún turno coincide con los filtros");
  });
});
