import { prisma } from "@nutri-bot/db";
import {
  PATIENT_ARCHIVE_TEXT,
  buildArchivedPatientList,
  buildPatientDirectory,
  type PatientDirectoryInput,
} from "@nutri-bot/core";
import { PageHeader } from "@/components/ui";
import { listPatientLastContacts } from "@nutri-bot/db/domain/conversationState";
import { getTenantProfessional } from "@nutri-bot/db/domain";
import { requirePageContext } from "@/lib/tenant-context";
import { ArchivedPatientList } from "../archived-patient-list";
import { NewPatientDialog } from "../new-patient-dialog";
import { PatientDirectory } from "../patient-directory";

export const dynamic = "force-dynamic";

// HU-019 (T14): la vista de archivadas es la misma ruta con `?vista=archivadas`.
const ARCHIVED_SELECT = { id: true, name: true, phone: true, whatsappJid: true, archivedAt: true } as const;

function listArchivedPatients(tenantId: string) {
  return prisma.patient.findMany({ where: { tenantId, archivedAt: { not: null } }, select: ARCHIVED_SELECT });
}

export default async function PacientesPage({
  searchParams,
}: {
  searchParams: Promise<{ vista?: string | string[] }>;
}) {
  const { vista } = await searchParams;
  // HU-025: pacientes del consultorio de la sesión y su agenda principal.
  const ctx = await requirePageContext();
  const { tenantId, agendaId } = ctx;
  const { timezone } = await getTenantProfessional(tenantId);
  if (vista === "archivadas") return archivedView(await listArchivedPatients(tenantId), timezone);

  const now = new Date();
  const activePatient = { tenantId, archivedAt: null };
  const [patients, nextAppointments, lastConsultations, archived] = await Promise.all([
    // Sin orderBy: el orden (alfabético es-AR y "Por completar") lo arma core.
    prisma.patient.findMany({
      // HU-019 (T8): solo activas; core además descarta archivadas.
      where: activePatient,
      select: {
        id: true,
        name: true,
        phone: true,
        whatsappJid: true,
        createdAt: true,
        archivedAt: true,
      },
    }),
    // Agrupado en la base: `take: 1` dentro de `patients` traería todo el historial de cada paciente.
    prisma.appointment.groupBy({
      by: ["patientId", "status"],
      where: {
        tenantId,
        agendaId,
        patient: activePatient,
        status: { in: ["CONFIRMED", "AWAITING_PAYMENT"] },
        startsAt: { gte: now },
      },
      _min: { startsAt: true },
    }),
    prisma.consultation.groupBy({
      by: ["patientId"],
      where: { tenantId, patient: activePatient },
      _max: { consultedAt: true },
    }),
    listArchivedPatients(tenantId),
  ]);

  const conversations = await listPatientLastContacts(ctx, patients.map((patient) => patient.whatsappJid));
  const lastContactByJid = new Map(conversations.map((c) => [c.patientJid, c.updatedAt]));
  const nextById = new Map<string, NonNullable<PatientDirectoryInput["nextAppointment"]>>();
  for (const { patientId, status, _min } of nextAppointments) {
    if (!_min.startsAt || (status !== "CONFIRMED" && status !== "AWAITING_PAYMENT")) continue;
    const known = nextById.get(patientId);
    if (!known || _min.startsAt < known.startsAt) nextById.set(patientId, { startsAt: _min.startsAt, status });
  }
  const lastConsultationById = new Map(lastConsultations.map((c) => [c.patientId, c._max.consultedAt]));
  const inputs: PatientDirectoryInput[] = patients.map((p) => ({
    ...p,
    nextAppointment: nextById.get(p.id) ?? null,
    lastConsultationAt: lastConsultationById.get(p.id) ?? null,
    lastContactAt: lastContactByJid.get(p.whatsappJid) ?? null,
  }));
  const { named, unnamed } = buildPatientDirectory(inputs, now, timezone);
  // El contador cuenta las mismas filas que muestra la vista (sin canales ni grupos).
  const archivedCount = buildArchivedPatientList(archivedInputs(archived), timezone).length;

  return (
    <PatientDirectory
      named={named}
      unnamed={unnamed}
      archivedCount={archivedCount}
      newPatient={<NewPatientDialog key="new" />}
    />
  );
}

type ArchivedSelect = { id: string; name: string | null; phone: string; whatsappJid: string; archivedAt: Date | null };

function archivedInputs(rows: ArchivedSelect[]) {
  return rows.flatMap((p) => (p.archivedAt ? [{ ...p, archivedAt: p.archivedAt }] : []));
}

/** HU-019 (D2, SDD 7.4): `/pacientes?vista=archivadas`. Sin "Nuevo paciente". */
function archivedView(archived: ArchivedSelect[], timezone: string) {
  const rows = buildArchivedPatientList(archivedInputs(archived), timezone);
  return (
    <div>
      <PageHeader
        title={PATIENT_ARCHIVE_TEXT.archivedTitle}
        back={{ href: "/pacientes", label: PATIENT_ARCHIVE_TEXT.backToPatients }}
      />
      <ArchivedPatientList rows={rows} />
    </div>
  );
}
