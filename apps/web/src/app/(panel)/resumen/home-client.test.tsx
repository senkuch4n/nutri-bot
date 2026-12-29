import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/confirm", () => ({ useConfirm: () => vi.fn() }));
vi.mock("@/lib/deferred-delete", () => ({ usePendingDeletions: () => new Set() }));
vi.mock("../appointment-cancel", () => ({ appointmentCancelKey: (id: string) => id, useScheduleAppointmentCancel: () => vi.fn() }));
vi.mock("../appointment-payment-modal", () => ({ AppointmentPaymentModal: () => null }));
vi.mock("../new-appointment-modal", () => ({ NewAppointmentModal: () => null }));
vi.mock("../turnos/appointment-detail-dialog", () => ({ AppointmentDetailDialog: () => null }));

import type { TurnosAppointment } from "../turnos/data";
import { homeWeek } from "@nutri-bot/core";
import { HomeClient } from "./home-client";

function turno(id: string, name: string, from: string, to: string, extra: Partial<TurnosAppointment> = {}): TurnosAppointment {
  return {
    id,
    startsAt: `${from}:00-03:00`,
    endsAt: `${to}:00-03:00`,
    status: "CONFIRMED",
    cancelledBy: null,
    cancelReason: null,
    reason: null,
    price: 20000,
    priceSnapshot: "20000",
    approvedAmounts: [],
    depositAmount: null,
    googleSynced: false,
    service: { id: "s", name: "Control mensual" },
    patient: { id: `p-${id}`, name, phone: "5493515550000", whatsappJid: "5493515550000@s.whatsapp.net", archived: false },
    consultation: null,
    ...extra,
  };
}

const D = "2026-12-23T";
const TODAY = [
  turno("a", "Ana Prueba", `${D}09:00`, `${D}10:00`, { status: "COMPLETED" }),
  turno("b", "Pedro Prueba", `${D}10:15`, `${D}11:00`),
  turno("c", "Sofía Prueba", `${D}12:00`, `${D}13:00`),
  turno("d", "Tomás Prueba", `${D}14:30`, `${D}15:00`),
  turno("e", "Elena Prueba", `${D}16:00`, `${D}17:00`),
];
const LATER = turno("f", "Carla Prueba", "2026-12-28T09:00", "2026-12-28T10:00");
const AWAITING = [
  turno("g", "Martín Prueba", "2026-12-24T10:00", "2026-12-24T11:00", { status: "AWAITING_PAYMENT", depositAmount: "8000" }),
  turno("h", "Julia Prueba", "2026-12-28T15:30", "2026-12-28T16:30", { status: "AWAITING_PAYMENT", depositAmount: "8000" }),
];

const TZ = "America/Argentina/Buenos_Aires";
const weekOf = (list: TurnosAppointment[]) =>
  homeWeek(list.map((a) => ({ status: a.status, startsAt: new Date(a.startsAt) })), "2026-12-23", TZ);

function render(props: Partial<Parameters<typeof HomeClient>[0]> = {}) {
  return renderToStaticMarkup(
    <HomeClient
      greetingName="Leo"
      todayLabel="Miércoles, 23 de diciembre"
      today={[]}
      week={weekOf([])}
      awaiting={[]}
      next={null}
      nowISO={`${D}11:35:00-03:00`}
      tz={TZ}
      currency="ARS"
      todayKey="2026-12-23"
      services={[]}
      {...props}
    />,
  );
}

describe("Inicio", () => {
  it("con turnos: el día, la semana, el próximo y las señas", () => {
    const html = render({ today: TODAY, week: weekOf(TODAY), next: TODAY[2]!, awaiting: AWAITING });
    expect(html).toContain("Hola Leo");
    expect(html).toContain("Quedan 3");
    expect(html).toContain("Miércoles 23: 5 turnos");
    expect(html).toContain("Hoy, 12:00");
    expect(html).toContain("Pendientes");
    expect(html.match(/Registrar seña/g)).toHaveLength(2);
    // Próximo, cuatro pendientes de hoy y dos señas.
    expect(html.match(/account-avatar-initials">[A-Z]{2}</g)).toHaveLength(7);
  });

  it("sin turnos hoy, el próximo de otro día igual se muestra", () => {
    const html = render({ next: LATER });
    expect(html).toContain("Carla Prueba");
    expect(html).toContain("Lunes 28 de diciembre, 9:00");
    expect(html).toContain("Miércoles 23: sin turnos");
    expect(html).toContain("No hay turnos esperando la seña.");
  });

  it("no muestra teléfonos: con nombre, ninguno; sin nombre, desenfocado", () => {
    const unnamed = turno("x", "", `${D}12:30`, `${D}13:00`);
    expect(render({ today: TODAY, next: LATER, awaiting: AWAITING })).not.toContain("0000");
    const awaiting = [{ ...unnamed, status: "AWAITING_PAYMENT" as const }];
    const html = render({ today: [unnamed], next: unnamed, awaiting });
    expect(html.match(/blur-\[4px\]/g)).toHaveLength(3);
    expect(html).not.toContain("555-0000");
  });

  it("sin nada agendado", () => {
    expect(render()).toContain("Sin turnos próximos");
  });
});
