/**
 * Consultas ficticias para ver Mensajes con contenido. Se las agrega a los pacientes de `seed:panel`, que tiene que
 * haber corrido antes, sin tocar nada más de ellos.
 *
 *   npm run seed:mensajes --workspace packages/db                 # carga (o vuelve a cargar) las consultas
 *   npm run seed:mensajes --workspace packages/db -- --borrar     # las borra
 *
 * Todas las filas propias tienen un id que empieza con "demo-mensajes-": solo toca esas. No encola ningún WhatsApp, y las
 * de fuera de horario ya van resumidas para que el bot no las avise. Solo corre contra localhost.
 */
import { pathToFileURL } from "node:url";
import type { Prisma } from "@prisma/client";
import { prisma } from "../index";
import { resolveLegacySchedulingScope } from "../domain/legacySchedulingScope";
import { assertLocalDatabase, PATIENTS } from "./seed-panel";

const PREFIX = "demo-mensajes-";
const HIDDEN_ID = `${PREFIX}p-oculto`;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type DemoInquiry = {
  /** Nombre en `PATIENTS`; un número es la posición de un contacto sin nombre; "oculto", el que no muestra su número. */
  from: string | number;
  /** Cuánto hace que escribió. */
  ago: number;
  messages: string[];
  night?: boolean;
  /** Cuánto tardó la respuesta. Sin esto, sigue pendiente. */
  answeredAfter?: number;
};

export const INQUIRIES: DemoInquiry[] = [
  { from: "Camila Herrera", ago: 12 * MINUTE, messages: ["Hola! Una consulta", "Puedo cambiar el yogur del desayuno por kéfir?", "Es que me cae mejor 🙈"] },
  { from: 19, ago: 50 * MINUTE, messages: ["Hola buenas, me pasaron tu contacto. Atendés chicos? Es para mi hija de 9 años"] },
  { from: "Valentina Sosa", ago: 3 * HOUR, messages: ["Me invitaron a un cumple el sábado y no sé qué puedo comer. Me llevo algo de casa o le pregunto a la anfitriona por el gluten?"] },
  { from: "Joaquín Medina", ago: 13 * HOUR, night: true, messages: ["Buenas noches, disculpe la hora", "Hoy me tomé la presión y me dio 15/9", "Comí afuera al mediodía, puede ser por eso?"] },
  { from: "oculto", ago: 16 * HOUR, night: true, messages: ["Hola, quería saber si trabajás con obra social"] },
  {
    from: "Agustina Romero", ago: 28 * HOUR,
    messages: [
      "Hola! Te cuento cómo vengo. Las náuseas aflojaron bastante, pero ahora me agarra muchísima hambre a la tarde y termino comiendo cualquier cosa.",
      "Probé con la colación que me diste y me queda corta.",
      "La obstetra me dijo que el peso viene bien, así que no sé si agrando la merienda o sumo otra colación.",
      "Qué te parece? Si querés lo vemos en el turno",
    ],
  },
  { from: "Nicolás Ferreyra", ago: 2 * DAY + 4 * HOUR, messages: ["El domingo corro 18k. Desayuno lo mismo que en los fondos cortos o sumo algo más?"] },
  { from: "Julieta Paz", ago: 4 * DAY, messages: ["Hola! Me pasás de nuevo el plan? Cambié de teléfono y lo perdí"] },

  { from: "Emilia Quiroga", ago: 6 * HOUR, answeredAfter: 40 * MINUTE, messages: ["Las lentejas cocidas se pueden freezar?", "Hice un montón jaja"] },
  { from: "Martina Ledesma", ago: 30 * HOUR, answeredAfter: 2 * HOUR, messages: ["Tengo parciales toda la semana, hay algo rápido que pueda llevarme para almorzar en la facu?"] },
  { from: "Tomás Aguirre", ago: 2 * DAY, answeredAfter: 5 * HOUR, messages: ["La creatina la tomo antes o después de entrenar?"] },
  { from: "Ramiro Castro", ago: 3 * DAY, answeredAfter: 11 * HOUR, night: true, messages: ["Perdón que falté al turno, se me complicó en el trabajo", "Puedo reprogramar?"] },
  { from: "Federico Luna", ago: 6 * DAY, answeredAfter: 90 * MINUTE, messages: ["Llegué a los 8.000 pasos toda la semana 💪"] },
  { from: 21, ago: 9 * DAY, answeredAfter: 3 * HOUR, messages: ["Hola, cuánto sale la primera consulta?"] },
  { from: "Camila Herrera", ago: 15 * DAY, answeredAfter: 50 * MINUTE, messages: ["El pan de masa madre cuenta como integral?"] },
];

async function removeDemo(tx: Prisma.TransactionClient) {
  const own = { id: { startsWith: PREFIX } };
  // Lo que se le haya cargado a mano al contacto de demo no es de esta seed: en ese caso no se borra nada.
  const foreign =
    (await tx.appointment.count({ where: { patientId: HIDDEN_ID } })) +
    (await tx.patientInquiry.count({ where: { patientId: HIDDEN_ID, NOT: own } }));
  if (foreign > 0) throw new Error("El contacto de demo tiene datos cargados a mano. Borralos primero; no se tocó nada.");
  const { count } = await tx.patientInquiry.deleteMany({ where: own });
  await tx.patient.deleteMany({ where: { id: HIDDEN_ID } });
  return count;
}

async function writeInquiries(tx: Prisma.TransactionClient, now: Date) {
  const { scope } = await resolveLegacySchedulingScope(tx);
  const { tenantId } = scope;
  const patientId = (from: DemoInquiry["from"]) => {
    if (from === "oculto") return HIDDEN_ID;
    const i = typeof from === "number" ? from : PATIENTS.findIndex((p) => p.name === from);
    return `demo-panel-p-${String(i + 1).padStart(2, "0")}`;
  };
  const ids = [...new Set(INQUIRIES.map((q) => patientId(q.from)))].filter((id) => id !== HIDDEN_ID);
  if ((await tx.patient.count({ where: { id: { in: ids }, tenantId } })) !== ids.length) {
    throw new Error("Faltan los pacientes de demo. Corré antes: npm run seed:panel --workspace packages/db");
  }

  const lid = "100000000000001";
  await tx.patient.create({
    data: { id: HIDDEN_ID, tenantId, phone: lid, whatsappJid: `${lid}@lid`, name: "Rocío", createdAt: new Date(now.getTime() - 16 * HOUR) },
  });
  await tx.patientInquiry.createMany({
    data: INQUIRIES.map((q, i) => {
      const receivedAt = new Date(now.getTime() - q.ago);
      const night = q.night ?? false;
      return {
        id: `${PREFIX}${String(i + 1).padStart(2, "0")}`,
        patientId: patientId(q.from),
        body: q.messages.join("\n"),
        receivedAt,
        lastMessageAt: new Date(receivedAt.getTime() + (q.messages.length - 1) * MINUTE),
        receivedAfterHours: night,
        digestedAt: night ? now : null,
        status: q.answeredAfter ? ("ANSWERED" as const) : ("PENDING" as const),
        answeredAt: q.answeredAfter ? new Date(receivedAt.getTime() + q.answeredAfter) : null,
      };
    }),
  });
}

export async function seedMensajes(db: Pick<typeof prisma, "$transaction">, { remove = false, now = new Date() } = {}) {
  return db.$transaction(async (tx) => {
    const removed = await removeDemo(tx);
    if (!remove) await writeInquiries(tx, now);
    return removed;
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const remove = process.argv.includes("--borrar");
  Promise.resolve()
    .then(() => assertLocalDatabase(process.env.DATABASE_URL))
    .then(() => seedMensajes(prisma, { remove }))
    .then((removed) => console.log(remove ? `Se borraron ${removed} consultas de demo.` : `Listo: ${INQUIRIES.length} consultas de demo.`))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
