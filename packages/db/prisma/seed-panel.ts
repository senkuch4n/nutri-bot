/**
 * Pacientes ficticios para ver el panel con contenido (Inicio, Pacientes, Turnos y la ficha): turnos de esta
 * semana, señas pendientes, consultas, evolución, planes y diario. Las fechas son relativas al día en que corre.
 *
 *   npm run seed:panel --workspace packages/db                 # carga (o vuelve a cargar) los datos
 *   npm run seed:panel --workspace packages/db -- --borrar     # los borra
 *
 * Todas las filas propias tienen un id que empieza con "demo-panel-": solo toca esas. Los teléfonos no existen (en
 * Argentina ningún abonado empieza con 0), así el bot no le puede escribir a nadie. Solo corre contra localhost.
 */
import { pathToFileURL } from "node:url";
import { Prisma } from "@prisma/client";
import { prisma } from "../index";
import { resolveLegacySchedulingScope } from "../domain/legacySchedulingScope";

const PREFIX = "demo-panel-";
const DAY = 86_400_000;

type Goal = "LOSE_WEIGHT" | "MAINTAIN" | "GAIN_WEIGHT" | "GAIN_MUSCLE";
type ServiceKey = "primera" | "seguimiento" | "antropometria";
/** Días desde hoy (negativo = pasado), hora local y servicio. */
type Visit = {
  day: number;
  at: string;
  service: ServiceKey;
  status?: "CANCELLED" | "NO_SHOW" | "AWAITING_PAYMENT";
  note?: string;
};
type DemoPatient = {
  name: string | null;
  area: string;
  sex?: "FEMALE" | "MALE";
  birth?: string;
  goal?: Goal;
  background?: string;
  goals?: string;
  risk?: boolean;
  heightCm?: number;
  /** Peso de la primera a la última medición, una cada tres semanas. */
  weights?: number[];
  waist?: [number, number];
  visits?: Visit[];
  plan?: string;
  diary?: string[];
  /** Días desde que se archivó. */
  archived?: number;
};

export const PATIENTS: DemoPatient[] = [
  {
    name: "Camila Herrera", area: "351", sex: "FEMALE", birth: "1994-03-12", goal: "LOSE_WEIGHT",
    background: "Hipotiroidismo controlado con levotiroxina.", goals: "Bajar 6 kg antes del otoño sin resignar energía.",
    heightCm: 164, weights: [78.4, 77.1, 75.9, 74.6, 73.8], waist: [94, 86], plan: "Plan descenso gradual",
    visits: [
      { day: -84, at: "09:00", service: "primera", note: "Primera consulta. Desayuna poco y cena tarde; arrancamos por ordenar horarios." },
      { day: -42, at: "09:30", service: "seguimiento", note: "Muy buena adherencia. Sumamos colación a media tarde." },
      { day: 0, at: "10:30", service: "seguimiento", note: "Bajó 0,8 kg. Mantiene la caminata diaria." },
      { day: 21, at: "10:00", service: "seguimiento" },
    ],
    diary: ["Desayuno: yogur con avena y frutillas.", "Cena: merluza al horno con calabaza."],
  },
  {
    name: "Tomás Aguirre", area: "11", sex: "MALE", birth: "1999-08-02", goal: "GAIN_MUSCLE",
    background: "Sin antecedentes. Entrena fuerza 5 veces por semana.", goals: "Subir 4 kg de masa muscular.",
    heightCm: 181, weights: [71.2, 72.0, 73.1, 74.3], waist: [80, 81], plan: "Plan hipercalórico",
    visits: [
      { day: -63, at: "18:00", service: "primera", note: "Buen punto de partida. Le cuesta llegar a la proteína del día." },
      { day: -21, at: "18:30", service: "antropometria", note: "Subió 1,1 kg con la cintura estable." },
      { day: 0, at: "14:00", service: "seguimiento" },
    ],
    diary: ["Post entreno: licuado de banana y tostadas con huevo."],
  },
  {
    name: "Valentina Sosa", area: "341", sex: "FEMALE", birth: "1988-11-25", goal: "MAINTAIN",
    background: "Celiaquía diagnosticada en 2019.", goals: "Sumar variedad sin gluten.", risk: true,
    heightCm: 170, weights: [62.5, 62.1, 62.3], waist: [74, 73], plan: "Plan sin gluten",
    visits: [
      { day: -50, at: "11:00", service: "primera", note: "Come siempre lo mismo por miedo a contaminarse. Trabajamos etiquetas." },
      { day: 0, at: "15:00", service: "seguimiento" },
    ],
  },
  {
    name: "Joaquín Medina", area: "261", sex: "MALE", birth: "1979-01-30", goal: "LOSE_WEIGHT",
    background: "Hipertensión, medicado con enalapril.", goals: "Bajar la presión y la cintura.", risk: true,
    heightCm: 175, weights: [96.8, 95.2, 93.9, 92.4], waist: [108, 101], plan: "Plan bajo en sodio",
    visits: [
      { day: -66, at: "16:00", service: "primera", note: "Come afuera casi todos los días. Primer objetivo: sacar el salero." },
      { day: -24, at: "16:30", service: "seguimiento", note: "Presión en 13/8. Muy motivado." },
      { day: 0, at: "16:30", service: "seguimiento" },
    ],
  },
  {
    name: "Martina Ledesma", area: "351", sex: "FEMALE", birth: "2001-05-17", goal: "GAIN_WEIGHT",
    background: "Bajo peso, controles clínicos al día.", goals: "Recuperar peso de a poco.",
    heightCm: 167, weights: [49.8, 50.6, 51.7],
    visits: [
      { day: -45, at: "10:00", service: "primera", note: "Se saltea almuerzos en época de parciales." },
      { day: 0, at: "18:00", service: "seguimiento" },
    ],
  },
  {
    name: "Federico Luna", area: "11", sex: "MALE", birth: "1985-09-09", goal: "LOSE_WEIGHT", goals: "Volver a su peso de antes de la pandemia.",
    heightCm: 178, weights: [89.5, 88.1], waist: [100, 97],
    visits: [
      { day: -30, at: "12:00", service: "primera", note: "Mucho sedentarismo. Arranca con 6.000 pasos." },
      { day: 0, at: "11:15", service: "seguimiento", note: "Cumplió los pasos 5 de 7 días." },
    ],
  },
  {
    name: "Agustina Romero", area: "342", sex: "FEMALE", birth: "1991-07-21", goal: "MAINTAIN",
    background: "Embarazo de 20 semanas, control obstétrico al día.", goals: "Acompañar el embarazo con buena alimentación.",
    heightCm: 162, weights: [61.0, 62.4, 64.1], plan: "Plan embarazo, segundo trimestre",
    visits: [
      { day: -40, at: "09:00", service: "primera", note: "Náuseas a la mañana. Porciones chicas y frecuentes." },
      { day: 1, at: "09:30", service: "seguimiento" },
    ],
  },
  {
    name: "Nicolás Ferreyra", area: "299", sex: "MALE", birth: "1996-12-04", goal: "GAIN_MUSCLE",
    goals: "Preparar una media maratón.", heightCm: 176, weights: [70.3, 69.8, 69.9], waist: [79, 78],
    visits: [
      { day: -3, at: "17:00", service: "antropometria", note: "Pliegues en rango. Ajustamos hidratos para los fondos largos." },
      { day: 18, at: "17:00", service: "seguimiento" },
    ],
  },
  {
    name: "Julieta Paz", area: "381", sex: "FEMALE", birth: "1983-02-14", goal: "LOSE_WEIGHT",
    background: "Resistencia a la insulina.", goals: "Ordenar las cenas y dormir mejor.",
    heightCm: 159, weights: [74.0, 73.2, 71.9, 71.1], waist: [92, 86], plan: "Plan control glucémico",
    visits: [
      { day: -70, at: "10:30", service: "primera", note: "Ansiedad a la noche. Trabajamos la merienda." },
      { day: -2, at: "10:30", service: "seguimiento", note: "Bajó 6 cm de cintura desde el inicio." },
      { day: 26, at: "10:30", service: "seguimiento" },
    ],
    diary: ["Merienda: tostadas de pan integral con queso y tomate."],
  },
  {
    name: "Ramiro Castro", area: "343", sex: "MALE", birth: "1972-06-08", goal: "LOSE_WEIGHT",
    background: "Colesterol LDL elevado.", goals: "Evitar la medicación.", heightCm: 172, weights: [84.6, 83.9],
    visits: [
      { day: -28, at: "08:30", service: "primera", note: "Asado dos veces por semana. Negociamos una." },
      { day: -1, at: "12:00", service: "seguimiento", status: "NO_SHOW" },
      { day: 4, at: "08:30", service: "seguimiento" },
    ],
  },
  {
    name: "Bianca Molina", area: "351", sex: "FEMALE", birth: "1997-10-19",
    visits: [{ day: 1, at: "11:00", service: "primera", status: "AWAITING_PAYMENT" }],
  },
  {
    name: "Santiago Vera", area: "11", sex: "MALE", birth: "1990-04-27",
    visits: [{ day: 4, at: "15:30", service: "primera", status: "AWAITING_PAYMENT" }],
  },
  {
    name: "Lola Benítez", area: "341", sex: "FEMALE", birth: "2003-01-11",
    visits: [{ day: 5, at: "10:00", service: "antropometria", status: "AWAITING_PAYMENT" }],
  },
  {
    name: "Emilia Quiroga", area: "223", sex: "FEMALE", birth: "1986-08-30", goal: "MAINTAIN",
    goals: "Aprender a cocinar para la semana.", heightCm: 168, weights: [65.2, 64.8],
    visits: [
      { day: -3, at: "09:00", service: "seguimiento", note: "Ya cocina los domingos. Próximo paso: legumbres." },
      { day: 2, at: "10:00", service: "seguimiento" },
    ],
  },
  {
    name: "Bruno Cabrera", area: "261", sex: "MALE", birth: "1993-03-03", goal: "GAIN_MUSCLE",
    heightCm: 183, weights: [82.0, 81.2, 80.9],
    visits: [
      { day: -160, at: "19:00", service: "primera", note: "Viene derivado por su entrenador." },
      { day: -120, at: "19:00", service: "seguimiento", note: "Sin cambios. Le cuesta sostener el registro." },
    ],
  },
  {
    name: "Paula Giménez", area: "387", sex: "FEMALE", birth: "1976-12-22", goal: "LOSE_WEIGHT",
    background: "Menopausia, vitamina D baja.", heightCm: 160, weights: [70.9, 70.1],
    visits: [
      { day: -150, at: "11:30", service: "primera", note: "Suplementación indicada por su médica." },
      { day: -110, at: "11:30", service: "seguimiento", status: "CANCELLED" },
    ],
  },
  { name: "Ignacio Ríos", area: "376", sex: "MALE", birth: "2000-07-07" },
  {
    name: "Delfina Acosta", area: "351", sex: "FEMALE", birth: "1995-05-05", archived: 40,
    visits: [{ day: -200, at: "09:00", service: "primera", note: "Se mudó a otra provincia." }],
  },
  { name: "Hernán Suárez", area: "11", sex: "MALE", birth: "1969-09-14", archived: 90 },
  { name: null, area: "351" },
  { name: null, area: "11" },
  { name: null, area: "264" },
];

const PLAN_MEALS: [string, [string, number][]][] = [
  ["Desayuno", [["Huevo entero", 100], ["Palta", 40], ["Naranja", 150]]],
  ["Almuerzo", [["Muslo de pollo sin piel", 150], ["Batata cocida", 150], ["Espinaca", 80], ["Aceite de oliva", 10]]],
  ["Merienda", [["Manzana", 150], ["Nueces", 20]]],
  ["Cena", [["Pescado merluza", 180], ["Calabaza", 200], ["Brócoli", 100]]],
];

const idOf = (kind: string, ...n: number[]) => `${PREFIX}${kind}-${n.map((i) => String(i + 1).padStart(2, "0")).join("-")}`;

/** 13 dígitos: 549 + característica + abonado que empieza con 0 (no existe) y termina en cuatro distintos. */
export function demoPhone(area: string, i: number): string {
  const last = String(1000 + ((i * 2741 + 3187) % 9000));
  return `549${area}${"0".repeat(10 - area.length - 4)}${last}`;
}

/** Hora argentina de un día relativo a hoy. */
function at(now: Date, day: number, time: string): Date {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date(now.getTime() + day * DAY));
  return new Date(`${key}T${time}:00-03:00`);
}

async function removeDemo(tx: Prisma.TransactionClient) {
  const own = { id: { startsWith: PREFIX } };
  // Lo que se le haya cargado a mano a un paciente de demo no es de esta seed: en ese caso no se borra nada.
  const foreign = await tx.appointment.count({ where: { patientId: { startsWith: PREFIX }, NOT: own } });
  if (foreign > 0) throw new Error(`Hay ${foreign} turno(s) cargados a mano a pacientes de demo. Borralos primero; no se tocó nada.`);
  await tx.appointment.deleteMany({ where: own });
  return (await tx.patient.deleteMany({ where: own })).count;
}

async function writePanel(tx: Prisma.TransactionClient, now: Date) {
  const { scope } = await resolveLegacySchedulingScope(tx);
  const { tenantId } = scope;
  const services = new Map((await tx.service.findMany({ where: { tenantId } })).map((s) => [s.name, s]));
  const service = (key: ServiceKey) => {
    const name = { primera: "Primera consulta", seguimiento: "Consulta de seguimiento", antropometria: "Antropometría" }[key];
    const found = services.get(name);
    if (!found) throw new Error(`Falta el servicio «${name}».`);
    return found;
  };
  const foods = new Map((await tx.food.findMany({ where: { source: "PROPIO", tenantId } })).map((f) => [f.name, f.id]));

  for (const [i, p] of PATIENTS.entries()) {
    const patientId = idOf("p", i);
    const phone = demoPhone(p.area, i);
    const visits = p.visits ?? [];
    const first = Math.min(-2, ...visits.map((v) => v.day), -21 * ((p.weights?.length ?? 1) - 1));
    await tx.patient.create({
      data: {
        id: patientId, tenantId, phone, whatsappJid: `${phone}@s.whatsapp.net`, name: p.name,
        birthDate: p.birth ? new Date(p.birth) : null, sex: p.sex ?? null, nutritionGoal: p.goal ?? null,
        archivedAt: p.archived ? new Date(now.getTime() - p.archived * DAY) : null,
        createdAt: p.name ? at(now, first - 1, "10:00") : new Date(now.getTime() - (i % 5 + 1) * 3 * 3_600_000),
      },
    });
    if (p.background || p.goals) {
      await tx.clinicalRecord.create({
        data: { id: idOf("cr", i), patientId, background: p.background ?? null, goals: p.goals ?? null, riskFlag: p.risk ?? false },
      });
    }

    let planId: string | null = null;
    if (p.plan) {
      planId = idOf("plan", i);
      await tx.nutritionPlan.create({
        data: {
          id: planId, patientId, tenantId, title: p.plan, status: "ACTIVE",
          meals: {
            create: PLAN_MEALS.map(([name, items], order) => ({
              name, order,
              // Un alimento que no esté en el catálogo va como texto.
              items: {
                create: items.map(([food, grams], n) =>
                  foods.has(food) ? { foodId: foods.get(food)!, quantityGrams: grams, order: n } : { customLabel: food, order: n },
                ),
              },
            })),
          },
        },
      });
    }

    for (const [n, v] of visits.entries()) {
      const s = service(v.service);
      const startsAt = at(now, v.day, v.at);
      const endsAt = new Date(startsAt.getTime() + s.durationMin * 60_000);
      const status = v.status ?? (endsAt < now ? "COMPLETED" : "CONFIRMED");
      const appointmentId = idOf("a", i, n);
      await tx.appointment.create({
        data: {
          ...scope, id: appointmentId, patientId, serviceId: s.id, startsAt, endsAt, status,
          createdBy: "PROFESSIONAL", priceSnapshot: s.price, needsGoogleSync: false,
          cancelledBy: status === "CANCELLED" ? "PATIENT" : null,
          cancelReason: status === "CANCELLED" ? "Se le superpuso con el trabajo" : null,
        },
      });
      // Pagos manuales: el bot no los consulta en Mercado Pago.
      if (status === "COMPLETED") {
        await tx.payment.create({
          data: { id: idOf("pay", i, n), appointmentId, kind: "FULL", amount: s.price, status: "APPROVED", provider: "manual", paidAt: endsAt },
        });
        await tx.consultation.create({
          data: { id: idOf("c", i, n), patientId, tenantId, appointmentId, consultedAt: startsAt, notes: v.note ?? null, planId },
        });
      }
      if (status === "AWAITING_PAYMENT") {
        await tx.payment.create({
          data: { id: idOf("pay", i, n), appointmentId, kind: "DEPOSIT", amount: s.price.mul(0.4), status: "PENDING", provider: "manual" },
        });
      }
    }

    const weights = p.weights ?? [];
    for (const [n, weightKg] of weights.entries()) {
      const t = weights.length > 1 ? n / (weights.length - 1) : 1;
      await tx.evolutionEntry.create({
        data: {
          id: idOf("e", i, n), patientId, tenantId, recordedAt: at(now, first + Math.round((-1 - first) * t), "09:00"), weightKg,
          heightCm: n === 0 ? p.heightCm : null,
          waistCm: p.waist ? Math.round((p.waist[0] + (p.waist[1] - p.waist[0]) * t) * 10) / 10 : null,
        },
      });
    }
    for (const [n, note] of (p.diary ?? []).entries()) {
      await tx.diaryEntry.create({ data: { id: idOf("d", i, n), patientId, note, createdAt: at(now, -1 - n, "13:15") } });
    }
  }
}

export async function seedPanel(db: Pick<typeof prisma, "$transaction">, { remove = false, now = new Date() } = {}) {
  return db.$transaction(
    async (tx) => {
      const removed = await removeDemo(tx);
      if (!remove) await writePanel(tx, now);
      return removed;
    },
    { timeout: 60_000 },
  );
}

export function assertLocalDatabase(url: string | undefined) {
  const host = url ? new URL(url).hostname : "";
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("Esta seed es solo para la base local.");
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const remove = process.argv.includes("--borrar");
  Promise.resolve()
    .then(() => assertLocalDatabase(process.env.DATABASE_URL))
    .then(() => seedPanel(prisma, { remove }))
    .then((removed) => console.log(remove ? `Se borraron ${removed} pacientes de demo.` : `Listo: ${PATIENTS.length} pacientes de demo.`))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
