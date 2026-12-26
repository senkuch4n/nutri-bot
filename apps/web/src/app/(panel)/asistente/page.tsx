import { assistantOpening, firstName } from "@nutri-bot/core";
import { getTenantProfessional } from "@nutri-bot/db/domain";
import { getProfessionalDisplayName } from "@/lib/shell";
import { requirePageContext } from "@/lib/tenant-context";
import { loadTurnos } from "../turnos/data";
import { AssistantChat } from "./assistant-chat";

export const dynamic = "force-dynamic";

/** Nombre de la variable que usa `lib/deepseek.ts`. Solo se muestra detrás de "Ver detalle técnico". */
const KEY_ENV_NAME = "API_KEY_IA_DEEPSEEK";

/** El nombre con el que nace un consultorio, hasta que se carga el real: no es para saludar. */
const SEED_NAME = "Nutricionista";
/** Alcanza para contar los de hoy y mañana, y para saber quién sigue. */
const UPCOMING_LIMIT = 40;

export default async function AsistentePage() {
  const ctx = await requirePageContext();
  const now = new Date();
  const [name, pro, upcoming] = await Promise.all([
    getProfessionalDisplayName(ctx.tenantId),
    getTenantProfessional(ctx.tenantId),
    loadTurnos(ctx, { status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] }, startsAt: { gte: now } }, UPCOMING_LIMIT),
  ]);
  const opening = assistantOpening(
    upcoming.map((a) => ({
      startsAt: new Date(a.startsAt),
      awaiting: a.status === "AWAITING_PAYMENT",
      patientId: a.patient.id,
      patientName: a.patient.name,
    })),
    now,
    pro.timezone,
  );
  // Solo un booleano y un texto llegan al cliente (nunca la clave).
  const available = Boolean(process.env[KEY_ENV_NAME]);
  return <AssistantChat available={available} keyEnvName={KEY_ENV_NAME} greetingName={name === SEED_NAME ? null : firstName(name)} opening={opening} />;
}
