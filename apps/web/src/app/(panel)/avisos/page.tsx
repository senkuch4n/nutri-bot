import { prisma, type MessageKind } from "@nutri-bot/db";
import { INQUIRY_REPLY_KEY_PREFIX, getTenantProfessional } from "@nutri-bot/db/domain";
import {
  MESSAGE_KIND_TEXT,
  OUTBOX_TEXT,
  broadcastRecipients,
  formatInTimeZone,
  groupBroadcasts,
  outboxDayLabel,
  outboxProgressText,
  outboxRecipientLabel,
  outboxRowStatus,
  patientInitials,
  type OutboxCounts,
  type OutboxStatus,
} from "@nutri-bot/core";
import { getBotShellStatus } from "@/lib/shell";
import { requirePageContext } from "@/lib/tenant-context";
import { AvisosView, type MessageRow } from "./avisos-view";
import { BroadcastForm } from "./broadcast-form";
import { ConnectionNotice } from "./connection-notice";
import { avisosOutboxWhere } from "./outbox-scope";

export const dynamic = "force-dynamic";

/** Filas de la lista. */
const MAX_ROWS = 100;
/** Lugares del grupo de avatares del aviso, tenga 8 pacientes o 500. Si no entran todas, el último es "+N". */
const CROWD_MAX = 7;

// Un valor nuevo del enum rompe el typecheck acá (SDD 4.1 de 017b-3).
const KIND_TEXT = MESSAGE_KIND_TEXT satisfies Record<MessageKind, string>;

const only = (status: OutboxStatus): OutboxCounts => ({ PENDING: 0, SENT: 0, FAILED: 0, [status]: 1 });

export default async function AvisosPage() {
  const { tenantId } = await requirePageContext();
  const pro = await getTenantProfessional(tenantId);
  const where = avisosOutboxWhere(tenantId);
  const isReply = { dedupeKey: { startsWith: INQUIRY_REPLY_KEY_PREFIX } };
  const [messages, grouped, broadcastGroups, patients, bot] = await Promise.all([
    prisma.outboundMessage.findMany({
      // Una respuesta a una consulta también es AD_HOC, pero va sola: no es un comunicado.
      where: { AND: [where, { OR: [{ kind: { not: "AD_HOC" } }, isReply] }] },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    }),
    prisma.outboundMessage.groupBy({ where, by: ["status"], _count: { _all: true } }),
    // Un aviso a todas es un mensaje por paciente: se cuentan en la base y se muestran en una sola fila.
    prisma.outboundMessage.groupBy({
      where: { ...where, kind: "AD_HOC", NOT: isReply },
      by: ["createdAt", "body", "status"],
      _count: { _all: true },
      _min: { id: true, toJid: true, lastError: true },
      orderBy: { createdAt: "desc" },
      take: MAX_ROWS,
    }),
    // HU-019 (D5): sin archivadas, igual que la action que encola.
    prisma.patient.findMany({
      where: { tenantId, archivedAt: null },
      select: { id: true, name: true, whatsappJid: true, archivedAt: true },
    }),
    getBotShellStatus(tenantId),
  ]);

  // D13: los mismos que encola el comunicado (solo personas, sin repetidos ni archivadas).
  const recipients = broadcastRecipients(patients);
  const patientByJid = new Map(patients.map((p) => [p.whatsappJid, p]));
  const shown = recipients.length > CROWD_MAX ? CROWD_MAX - 1 : CROWD_MAX;
  // Al cliente van el id y las iniciales, nunca el número.
  const crowd = recipients
    .map((jid) => {
      const patient = patientByJid.get(jid)!;
      return { id: patient.id, initials: patientInitials(patient.name) };
    })
    // Primero las que tienen nombre: un avatar vacío no dice nada.
    .sort((a, b) => Number(b.initials !== "") - Number(a.initials !== ""))
    .slice(0, shown);

  const counts = { PENDING: 0, SENT: 0, FAILED: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;

  const broadcasts = groupBroadcasts(
    broadcastGroups.map((g) => ({
      id: g._min.id ?? "",
      toJid: g._min.toJid ?? "",
      lastError: g._min.lastError,
      body: g.body,
      createdAt: g.createdAt,
      status: g.status,
      count: g._count._all,
    })),
  );
  const items = [
    ...messages.map((m) => ({ ...m, reply: m.kind === "AD_HOC", total: 1, counts: only(m.status) })),
    ...broadcasts.map((b) => ({ ...b, reply: false, kind: "AD_HOC" as const })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, MAX_ROWS);

  // Nombres por toJid, solo de los mensajes de la lista (también de pacientes archivadas).
  const jids = [...new Set(items.filter((m) => m.total === 1).map((m) => m.toJid))];
  const named = jids.length
    ? await prisma.patient.findMany({
        where: { tenantId, whatsappJid: { in: jids } },
        select: { id: true, whatsappJid: true, name: true },
      })
    : [];
  const namedByJid = new Map(named.map((p) => [p.whatsappJid, p]));

  const now = new Date();
  const rows: MessageRow[] = items.map((m) => {
    const broadcast = m.total > 1;
    const patient = broadcast ? undefined : namedByJid.get(m.toJid);
    const to = broadcast
      ? OUTBOX_TEXT.broadcastTo(m.total)
      : outboxRecipientLabel({ toJid: m.toJid, patientName: patient?.name ?? null, professionalJid: pro.phoneJid });
    return {
      id: m.id,
      broadcast,
      status: outboxRowStatus(m.counts),
      statusLabel: outboxProgressText(m.counts),
      counts: m.counts,
      kindLabel: broadcast ? OUTBOX_TEXT.broadcastKind : m.reply ? OUTBOX_TEXT.replyKind : KIND_TEXT[m.kind],
      to,
      avatar: { seed: patient?.id ?? to, initials: patientInitials(patient?.name ?? null) },
      body: m.body,
      error: m.counts.FAILED > 0 ? m.lastError : null,
      day: outboxDayLabel(m.createdAt, now, pro.timezone),
      time: formatInTimeZone(m.createdAt, pro.timezone, "H:mm"),
      atISO: m.createdAt.toISOString(),
    };
  });

  return (
    // Acento en negro, como la ficha y el resumen (globals.css, .ink-accent).
    <div className="ink-accent">
      <h1 className="mb-6 text-title-1 font-medium">Avisos</h1>
      <BroadcastForm patientCount={recipients.length} crowd={crowd} connected={bot !== "disconnected"} />
      {bot === "disconnected" ? <ConnectionNotice pending={counts.PENDING} /> : null}
      <AvisosView rows={rows} counts={counts} intervalSeconds={8} />
    </div>
  );
}
