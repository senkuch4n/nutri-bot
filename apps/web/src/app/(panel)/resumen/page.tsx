import { calendarDayPanelTitle, firstName, dayKeyInTz, homeWeek, homeWeekRange } from "@nutri-bot/core";
import { getTenantProfessional } from "@nutri-bot/db/domain";
import { listServices } from "@/lib/services";
import { requirePageContext } from "@/lib/tenant-context";
import { getProfessionalDisplayName } from "@/lib/shell";
import { loadTurnos } from "../turnos/data";
import { HomeClient } from "./home-client";

export const dynamic = "force-dynamic";

/** Cuántos turnos esperando la seña se listan en el Inicio (los más próximos). */
const AWAITING_LIMIT = 20;

/**
 * Inicio del panel (referencia 2026-10-31): saludo con los turnos de hoy, la semana, el próximo
 * turno, la lista de hoy y los turnos que esperan la seña. Todo sale de los datos que ya usa /turnos.
 */
export default async function HomePage() {
  const ctx = await requirePageContext();
  const pro = await getTenantProfessional(ctx.tenantId);
  const tz = pro.timezone;
  const now = new Date();
  const todayKey = dayKeyInTz(now, tz);
  const range = homeWeekRange(todayKey, tz);

  const [name, services, week, awaiting, next] = await Promise.all([
    getProfessionalDisplayName(ctx.tenantId),
    listServices(ctx, { activeOnly: true }),
    loadTurnos(ctx, { startsAt: { gte: range.from, lt: range.to }, status: { in: ["CONFIRMED", "COMPLETED", "NO_SHOW"] } }),
    loadTurnos(ctx, { status: "AWAITING_PAYMENT", startsAt: { gte: now } }, AWAITING_LIMIT),
    loadTurnos(ctx, { status: "CONFIRMED", startsAt: { gte: now } }, 1),
  ]);

  const today = week.filter((a) => dayKeyInTz(new Date(a.startsAt), tz) === todayKey);

  return (
    <HomeClient
      greetingName={firstName(name)}
      todayLabel={calendarDayPanelTitle(todayKey, todayKey)}
      today={today}
      week={homeWeek(week.map((a) => ({ status: a.status, startsAt: new Date(a.startsAt) })), todayKey, tz)}
      awaiting={awaiting}
      next={next[0] ?? null}
      nowISO={now.toISOString()}
      tz={tz}
      currency={pro.currency}
      todayKey={todayKey}
      services={services.map((s) => ({ id: s.id, name: s.name, durationMin: s.durationMin }))}
    />
  );
}
