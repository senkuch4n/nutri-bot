import "server-only";
import { prisma } from "@nutri-bot/db";
import type { TenantScope } from "@nutri-bot/db/domain/tenantScope";
import {
  canRegisterAppointmentPayment,
  computeDepositAmount,
  monthKeyInTz,
  monthRangeInTz,
  newestAppointmentFirst,
  patientDisplayName,
  paymentMonthBaseline,
  paymentMonthWindow,
  shiftMonthKey,
  summarizeAppointmentPayments,
  summarizePaymentMonths,
  type DepositKind,
  type OwedAppointment,
  type PaymentMonthBaseline,
  type PaymentsMonth,
} from "@nutri-bot/core";

/** Turno que admite un pago: el que quedó debiendo, el que viene y el que espera la seña. */
export interface PayableAppointment extends OwedAppointment {
  /** Seña del servicio; null si no pide. */
  deposit: number | null;
}

export interface AwaitingDeposit extends PayableAppointment {
  deposit: number;
  price: number;
  /** ISO. Desde acá el bot cancela la reserva sola. */
  expiresAt: string;
}

export interface PaymentsScreen {
  data: PaymentsMonth;
  baseline: PaymentMonthBaseline;
  /** Reservas que esperan la seña (solo en el mes en curso). */
  awaiting: AwaitingDeposit[];
  /** Para «Registrar pago»: las que se deben de todos los meses del gráfico y las próximas. */
  payable: PayableAppointment[];
}

const UPCOMING_DAYS = 30;
/** El mismo plazo que expireStalePendingPayments. */
const DEPOSIT_MINUTES = 15;

const PATIENT = { select: { id: true, name: true, phone: true, whatsappJid: true } } as const;

/** Pagos de un mes. Siempre acotado al consultorio y la agenda del contexto (HU-025). */
export async function loadPaymentsScreen(
  t: TenantScope,
  options: { month: string; now: Date; tz: string },
): Promise<PaymentsScreen> {
  const { month, now, tz } = options;
  const currentMonth = monthKeyInTz(now, tz);
  const window = paymentMonthWindow(month, currentMonth);
  // Un mes más atrás que el gráfico: el primero también se compara con el anterior.
  const from = monthRangeInTz(shiftMonthKey(window[0]!, -1), tz).from;
  const to = monthRangeInTz(window.at(-1)!, tz).to;
  const own = { tenantId: t.tenantId, agendaId: t.agendaId };
  const viewed = monthRangeInTz(month, tz);

  const [payments, collected, appointments] = await Promise.all([
    prisma.payment.findMany({
      where: { status: "APPROVED", paidAt: { gte: from, lt: to }, appointment: own },
      select: { paidAt: true, amount: true },
    }),
    prisma.payment.findMany({
      where: { status: "APPROVED", paidAt: { gte: viewed.from, lt: viewed.to }, appointment: own },
      select: {
        id: true,
        appointmentId: true,
        paidAt: true,
        amount: true,
        provider: true,
        appointment: { select: { patient: PATIENT, service: { select: { name: true } } } },
      },
      orderBy: [{ paidAt: "desc" }, { id: "asc" }],
    }),
    prisma.appointment.findMany({
      where: {
        ...own,
        status: { in: ["CONFIRMED", "COMPLETED", "AWAITING_PAYMENT"] },
        startsAt: { gte: from, lt: new Date(now.getTime() + UPCOMING_DAYS * 86_400_000) },
      },
      select: {
        id: true,
        status: true,
        startsAt: true,
        createdAt: true,
        priceSnapshot: true,
        patient: PATIENT,
        service: { select: { name: true, requiresDeposit: true, depositKind: true, depositValue: true } },
        payments: { where: { status: "APPROVED" }, select: { amount: true } },
      },
    }),
  ]);

  const paid = payments.map((p) => ({ paidAt: p.paidAt!, amount: Number(p.amount) }));
  const patientOf = (p: { id: string; name: string | null; phone: string; whatsappJid: string }) => ({
    id: p.id,
    name: p.name?.trim() || null,
    label: patientDisplayName(p),
  });

  const payable: PayableAppointment[] = [];
  const awaiting: AwaitingDeposit[] = [];
  for (const a of appointments) {
    const price = Number(a.priceSnapshot);
    const summary = summarizeAppointmentPayments(price, a.payments.map((p) => Number(p.amount)));
    const { requiresDeposit, depositKind, depositValue } = a.service;
    const deposit =
      requiresDeposit && depositKind && depositValue ? computeDepositAmount(price, depositKind as DepositKind, Number(depositValue)) : 0;
    const row: PayableAppointment = {
      appointmentId: a.id,
      startsAt: a.startsAt.toISOString(),
      patient: patientOf(a.patient),
      service: a.service.name,
      balance: summary.balance,
      deposit: deposit > 0 ? deposit : null,
    };
    if (a.status !== "AWAITING_PAYMENT") {
      if (canRegisterAppointmentPayment(a.status, summary)) payable.push(row);
    } else if (summary.state === "none" && a.startsAt > now) {
      const expiresAt = new Date(a.createdAt.getTime() + DEPOSIT_MINUTES * 60_000).toISOString();
      awaiting.push({ ...row, deposit: row.deposit ?? price, price, expiresAt });
    }
  }
  payable.sort(newestAppointmentFirst);
  awaiting.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));

  const owed = payable.filter((a) => new Date(a.startsAt) <= now);
  const months = summarizePaymentMonths(window, paid, owed.map((a) => ({ startsAt: new Date(a.startsAt), balance: a.balance })), tz);

  return {
    data: {
      month,
      currentMonth,
      months,
      owed: owed.filter((a) => monthKeyInTz(new Date(a.startsAt), tz) === month),
      collected: collected.map((p) => ({
        id: p.id,
        appointmentId: p.appointmentId,
        paidAt: p.paidAt!.toISOString(),
        amount: Number(p.amount),
        provider: p.provider === "manual" ? "manual" : "mercadopago",
        patient: patientOf(p.appointment.patient),
        service: p.appointment.service.name,
      })),
    },
    baseline: paymentMonthBaseline({ month, currentMonth, payments: paid, now, tz }),
    awaiting: month === currentMonth ? awaiting : [],
    payable: [...awaiting, ...payable],
  };
}
