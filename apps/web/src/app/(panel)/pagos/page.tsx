import { dayKeyInTz, isValidMonthKey, monthKeyInTz } from "@nutri-bot/core";
import { getTenantProfessional } from "@nutri-bot/db/domain";
import { requirePageContext } from "@/lib/tenant-context";
import { loadPaymentsScreen } from "./data";
import { PaymentsClient } from "./payments-client";

export const dynamic = "force-dynamic";

/** `?mes=yyyy-MM` (D12). Inválido o futuro → el mes en curso, en la zona de la profesional. */
function resolveMonth(raw: string | string[] | undefined, current: string): string {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && isValidMonthKey(value) && value <= current ? value : current;
}

/** Lo cobrado y lo que falta cobrar de un mes. */
export default async function PagosPage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  const ctx = await requirePageContext();
  const [pro, { mes }] = await Promise.all([getTenantProfessional(ctx.tenantId), searchParams]);
  const tz = pro.timezone;
  const now = new Date();
  const screen = await loadPaymentsScreen(ctx, { month: resolveMonth(mes, monthKeyInTz(now, tz)), now, tz });
  return <PaymentsClient {...screen} nowISO={now.toISOString()} todayKey={dayKeyInTz(now, tz)} tz={tz} currency={pro.currency} />;
}
