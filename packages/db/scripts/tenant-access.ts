// HU-025 (6.5): operación de accesos a consultorios por script. Dry-run por defecto; --apply escribe.
// Uso: DATABASE_URL=... tsx scripts/tenant-access.ts <subcomando> [opciones]
// Nunca imprime el `sub` completo ni stacks. Los errores salen con un mensaje fijo.
import { pathToFileURL } from "node:url";
import {
  SUPPORT_GRANT_DEFAULT_HOURS,
  SUPPORT_GRANT_MAX_HOURS,
  canonicalEmail,
  supportGrantWindow,
  validateSupportReason,
} from "@nutri-bot/core";
import { PrismaClient, type Prisma, type SupportAccessMode, type TenantRole } from "@prisma/client";

export const USAGE = [
  "Usage: tenant-access <command> [options]",
  "  pending",
  "  members --tenant <id>",
  "  grant --email <email> --tenant <id> --role OWNER|STAFF [--apply]",
  "  revoke --email <email> --tenant <id> [--apply]",
  "  forget-pending --email <email> [--apply]",
  "  operator-grant --email <email> [--apply]",
  "  operator-revoke --email <email> [--apply]",
  "  support-grant --email <email> --tenant <id> --mode read-only|read-write --reason \"<text>\" [--hours <1-168>] [--apply]",
  "  support-revoke --grant <id> [--apply]",
  "  support-list [--tenant <id>]",
  "  audit --tenant <id> [--since <n>h|<n>d]",
  "Dry run by default; --apply writes in a locked transaction. DATABASE_URL must be set explicitly.",
].join("\n");

export class TenantAccessScriptError extends Error {}

export type Command =
  | { name: "help" }
  | { name: "pending" }
  | { name: "members"; tenantId: string }
  | { name: "grant"; email: string; tenantId: string; role: TenantRole; apply: boolean }
  | { name: "revoke"; email: string; tenantId: string; apply: boolean }
  | { name: "forget-pending"; email: string; apply: boolean }
  // 025d (16.7): acceso de soporte de plataforma.
  | { name: "operator-grant"; email: string; apply: boolean }
  | { name: "operator-revoke"; email: string; apply: boolean }
  | {
    name: "support-grant"; email: string; tenantId: string; mode: SupportAccessMode; reason: string; hours: number;
    apply: boolean;
  }
  | { name: "support-revoke"; grantId: string; apply: boolean }
  | { name: "support-list"; tenantId: string | null }
  | { name: "audit"; tenantId: string; sinceHours: number };

/** values: obligatorios; optional: pueden faltar (025d). */
const FLAGS: Record<
  Exclude<Command["name"], "help">,
  { values: readonly string[]; optional?: readonly string[]; apply: boolean }
> = {
  pending: { values: [], apply: false },
  members: { values: ["--tenant"], apply: false },
  grant: { values: ["--email", "--tenant", "--role"], apply: true },
  revoke: { values: ["--email", "--tenant"], apply: true },
  "forget-pending": { values: ["--email"], apply: true },
  "operator-grant": { values: ["--email"], apply: true },
  "operator-revoke": { values: ["--email"], apply: true },
  "support-grant": { values: ["--email", "--tenant", "--mode", "--reason"], optional: ["--hours"], apply: true },
  "support-revoke": { values: ["--grant"], apply: true },
  "support-list": { values: [], optional: ["--tenant"], apply: false },
  audit: { values: ["--tenant"], optional: ["--since"], apply: false },
};

/** Subcomandos de 025d: con --apply toman también el lock de las tablas de plataforma. */
const PLATFORM_COMMANDS: ReadonlySet<string> = new Set(["operator-grant", "operator-revoke", "support-grant", "support-revoke"]);
const AUDIT_MAX_SINCE_HOURS = 90 * 24;

const TENANT_ID = /^[A-Za-z0-9_-]{1,64}$/;
// Misma forma que valida legacy-memberships.ts para un email canónico.
const EMAIL =
  /^[a-z0-9_!#$%&'*+/=?^`{|}~-]+(?:\.[a-z0-9_!#$%&'*+/=?^`{|}~-]+)*@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

const usageError = () => new TenantAccessScriptError(USAGE);

/** Validación pura de argumentos (testeada con vitest). Tira TenantAccessScriptError con el uso o un mensaje fijo. */
export function parseArgs(argv: readonly string[]): Command {
  const [name, ...rest] = argv;
  if (name === "--help" && rest.length === 0) return { name: "help" };
  if (!name || !(name in FLAGS)) throw usageError();
  const spec = FLAGS[name as keyof typeof FLAGS];
  const optional = spec.optional ?? [];
  const values = new Map<string, string>();
  let apply = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i]!;
    if (flag === "--apply" && spec.apply && !apply) {
      apply = true;
      continue;
    }
    const value = rest[i + 1];
    const known = spec.values.includes(flag) || optional.includes(flag);
    if (!known || values.has(flag) || value === undefined || value.startsWith("--")) {
      throw usageError();
    }
    values.set(flag, value);
    i++;
  }
  if (spec.values.some((flag) => !values.has(flag))) throw usageError();

  const tenant = values.get("--tenant");
  if (tenant !== undefined && !TENANT_ID.test(tenant)) throw new TenantAccessScriptError("Invalid tenant id.");
  const rawEmail = values.get("--email");
  let email: string | undefined;
  if (rawEmail !== undefined) {
    email = canonicalEmail(rawEmail);
    if (email.length > 254 || !EMAIL.test(email)) throw new TenantAccessScriptError("Invalid email.");
  }
  const role = values.get("--role");
  if (role !== undefined && role !== "OWNER" && role !== "STAFF") throw new TenantAccessScriptError("Invalid role.");
  const rawMode = values.get("--mode");
  let mode: SupportAccessMode | undefined;
  if (rawMode !== undefined) {
    if (rawMode === "read-only") mode = "READ_ONLY";
    else if (rawMode === "read-write") mode = "READ_WRITE";
    else throw new TenantAccessScriptError("Invalid mode.");
  }
  const rawReason = values.get("--reason");
  let reason: string | undefined;
  if (rawReason !== undefined) {
    const checked = validateSupportReason(rawReason);
    if (!checked.ok) throw new TenantAccessScriptError("Invalid reason.");
    reason = checked.reason;
  }
  const rawHours = values.get("--hours");
  let hours = SUPPORT_GRANT_DEFAULT_HOURS;
  if (rawHours !== undefined) {
    hours = /^[0-9]{1,3}$/.test(rawHours) ? Number(rawHours) : Number.NaN;
    if (!Number.isInteger(hours) || hours < 1 || hours > SUPPORT_GRANT_MAX_HOURS) {
      throw new TenantAccessScriptError("Invalid hours.");
    }
  }
  const grantId = values.get("--grant");
  if (grantId !== undefined && !TENANT_ID.test(grantId)) throw new TenantAccessScriptError("Invalid grant id.");
  const rawSince = values.get("--since");
  let sinceHours = 24;
  if (rawSince !== undefined) {
    const match = /^([0-9]{1,4})([hd])$/.exec(rawSince);
    sinceHours = match ? Number(match[1]) * (match[2] === "d" ? 24 : 1) : Number.NaN;
    if (!Number.isInteger(sinceHours) || sinceHours < 1 || sinceHours > AUDIT_MAX_SINCE_HOURS) {
      throw new TenantAccessScriptError("Invalid since.");
    }
  }

  switch (name) {
    case "pending":
      return { name };
    case "members":
      return { name, tenantId: tenant! };
    case "grant":
      return { name, email: email!, tenantId: tenant!, role: role as TenantRole, apply };
    case "revoke":
      return { name, email: email!, tenantId: tenant!, apply };
    case "operator-grant":
    case "operator-revoke":
      return { name, email: email!, apply };
    case "support-grant":
      return { name, email: email!, tenantId: tenant!, mode: mode!, reason: reason!, hours, apply };
    case "support-revoke":
      return { name, grantId: grantId!, apply };
    case "support-list":
      return { name, tenantId: tenant ?? null };
    case "audit":
      return { name, tenantId: tenant!, sinceHours };
    default:
      return { name: "forget-pending", email: email!, apply };
  }
}

/** Últimos 4 caracteres del sub, nunca el valor completo. */
export function maskSubject(subject: string | null): string {
  if (!subject) return "-";
  return subject.length > 8 ? `…${subject.slice(-4)}` : "…";
}

const iso = (date: Date | null) => (date ? date.toISOString() : "-");
const counts = (apply: boolean, values: Record<string, number>) =>
  `${apply ? "applied" : "dry-run"} ${Object.entries(values).map(([k, v]) => `${k}=${v}`).join(" ")}`;

type Tx = Prisma.TransactionClient;
type UserRow = { id: string; googleSubject: string | null };

async function findUserByEmail(tx: Tx, email: string): Promise<UserRow> {
  // Emails históricos pueden tener mayúsculas o espacios; se comparan en forma canónica sin reescribirlos.
  const rows = await tx.$queryRaw<UserRow[]>`
    SELECT id, "googleSubject" FROM "User" WHERE lower(btrim(email)) = ${email} LIMIT 2`;
  if (rows.length === 0) throw new TenantAccessScriptError("User not found.");
  if (rows.length > 1) throw new TenantAccessScriptError("Ambiguous email: more than one user matches.");
  return rows[0]!;
}

async function requireTenant(tx: Tx, tenantId: string) {
  if (!await tx.tenant.findUnique({ where: { id: tenantId }, select: { id: true } })) {
    throw new TenantAccessScriptError("Tenant not found.");
  }
}

async function pending(tx: Tx): Promise<string[]> {
  // Pendiente = sin membresía y sin ser operador de plataforma activo (025d).
  const users = await tx.user.findMany({
    where: { memberships: { none: {} }, NOT: { platformOperator: { is: { revokedAt: null } } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { email: true, createdAt: true, lastSignInAt: true, googleSubject: true },
  });
  return [
    `pending users=${users.length}`,
    ...users.map((u) => [u.email, iso(u.createdAt), iso(u.lastSignInAt), maskSubject(u.googleSubject)].join("\t")),
  ];
}

async function members(tx: Tx, tenantId: string): Promise<string[]> {
  await requireTenant(tx, tenantId);
  const rows = await tx.tenantMembership.findMany({
    where: { tenantId },
    orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
    select: { role: true, createdAt: true, user: { select: { email: true } } },
  });
  return [`members tenant=${tenantId} count=${rows.length}`, ...rows.map((m) => [m.user.email, m.role, iso(m.createdAt)].join("\t"))];
}

async function grant(tx: Tx, c: Extract<Command, { name: "grant" }>): Promise<string[]> {
  await requireTenant(tx, c.tenantId);
  const agenda = await tx.agenda.findFirst({ where: { tenantId: c.tenantId, isPrimary: true }, select: { id: true } });
  if (!agenda) throw new TenantAccessScriptError("Tenant has no primary agenda.");
  const user = await findUserByEmail(tx, c.email);
  if (!user.googleSubject) throw new TenantAccessScriptError("User has no verified Google identity.");
  // C6 (025d): un operador de plataforma activo no puede tener membresía.
  if (await isActiveOperator(tx, user.id)) throw new TenantAccessScriptError("User is a platform operator.");
  const existing = await tx.tenantMembership.findMany({ where: { userId: user.id }, select: { tenantId: true, role: true } });
  if (existing.some((m) => m.tenantId !== c.tenantId)) {
    throw new TenantAccessScriptError("User already has a membership in another tenant.");
  }
  const same = existing.find((m) => m.tenantId === c.tenantId);
  if (same && same.role !== c.role) throw new TenantAccessScriptError("User already has a different role in this tenant.");
  if (same) return [counts(c.apply, { memberships_created: 0, memberships_unchanged: 1 })];
  if (c.apply) await tx.tenantMembership.create({ data: { tenantId: c.tenantId, userId: user.id, role: c.role } });
  return [counts(c.apply, { memberships_created: 1, memberships_unchanged: 0 })];
}

async function revoke(tx: Tx, c: Extract<Command, { name: "revoke" }>): Promise<string[]> {
  await requireTenant(tx, c.tenantId);
  const user = await findUserByEmail(tx, c.email);
  const membership = await tx.tenantMembership.findUnique({
    where: { tenantId_userId: { tenantId: c.tenantId, userId: user.id } },
    select: { role: true },
  });
  if (!membership) throw new TenantAccessScriptError("User has no membership in this tenant.");
  if (membership.role === "OWNER") {
    const owners = await tx.tenantMembership.count({ where: { tenantId: c.tenantId, role: "OWNER" } });
    if (owners <= 1) throw new TenantAccessScriptError("Cannot revoke the last OWNER of the tenant.");
  }
  if (c.apply) {
    await tx.tenantMembership.delete({ where: { tenantId_userId: { tenantId: c.tenantId, userId: user.id } } });
  }
  return [counts(c.apply, { memberships_deleted: 1 })];
}

async function forgetPending(tx: Tx, c: Extract<Command, { name: "forget-pending" }>): Promise<string[]> {
  const user = await findUserByEmail(tx, c.email);
  if (await tx.tenantMembership.count({ where: { userId: user.id } }) > 0) {
    throw new TenantAccessScriptError("User has a membership; revoke it first.");
  }
  // 025d: operador (activo o revocado) o con auditoría de plataforma → no se borra (FK RESTRICT, historial).
  const operator = await tx.platformOperator.findUnique({ where: { userId: user.id }, select: { userId: true } });
  const auditRows = await tx.platformAuditEvent.count({ where: { actorUserId: user.id } });
  if (operator || auditRows > 0) throw new TenantAccessScriptError("User has platform access history.");
  if (c.apply) await tx.user.delete({ where: { id: user.id } });
  return [counts(c.apply, { users_deleted: 1 })];
}

// ---------------------------------------------------------------------------------------------
// 025d (16.7): operadores de plataforma y permisos de soporte. `now` es el now() de la transacción, el
// mismo reloj que usan los defaults y los CHECK de la base.
// ---------------------------------------------------------------------------------------------

async function isActiveOperator(tx: Tx, userId: string): Promise<boolean> {
  const operator = await tx.platformOperator.findUnique({ where: { userId }, select: { revokedAt: true } });
  return operator !== null && operator.revokedAt === null;
}

async function requireActiveOperator(tx: Tx, email: string): Promise<UserRow> {
  const user = await findUserByEmail(tx, email);
  if (!await isActiveOperator(tx, user.id)) throw new TenantAccessScriptError("User is not an active operator.");
  return user;
}

const activeGrantWhere = (now: Date) => ({ revokedAt: null, startsAt: { lte: now }, expiresAt: { gt: now } });

async function operatorGrant(tx: Tx, c: Extract<Command, { name: "operator-grant" }>): Promise<string[]> {
  const user = await findUserByEmail(tx, c.email);
  if (!user.googleSubject) throw new TenantAccessScriptError("User is not linked.");
  if (await tx.tenantMembership.count({ where: { userId: user.id } }) > 0) {
    throw new TenantAccessScriptError("User has a clinic membership.");
  }
  const existing = await tx.platformOperator.findUnique({ where: { userId: user.id }, select: { revokedAt: true } });
  if (existing && existing.revokedAt === null) throw new TenantAccessScriptError("Already an operator.");
  if (c.apply) {
    if (existing) await tx.platformOperator.update({ where: { userId: user.id }, data: { revokedAt: null } });
    else await tx.platformOperator.create({ data: { userId: user.id } });
    await tx.platformAuditEvent.create({ data: { action: "OPERATOR_GRANTED", actorUserId: user.id } });
  }
  return [counts(c.apply, { operators_granted: 1 })];
}

async function operatorRevoke(tx: Tx, c: Extract<Command, { name: "operator-revoke" }>, now: Date): Promise<string[]> {
  const user = await requireActiveOperator(tx, c.email);
  const grants = await tx.supportGrant.findMany({
    where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } },
    select: { id: true, tenantId: true },
  });
  if (c.apply) {
    for (const g of grants) {
      await tx.supportGrant.update({ where: { id: g.id }, data: { revokedAt: now } });
      await tx.platformAuditEvent.create({
        data: { action: "GRANT_REVOKED", actorUserId: user.id, tenantId: g.tenantId, grantId: g.id },
      });
    }
    await tx.platformOperator.update({ where: { userId: user.id }, data: { revokedAt: now } });
    await tx.platformAuditEvent.create({ data: { action: "OPERATOR_REVOKED", actorUserId: user.id } });
  }
  return [counts(c.apply, { operators_revoked: 1, grants_revoked: grants.length })];
}

async function supportGrant(tx: Tx, c: Extract<Command, { name: "support-grant" }>, now: Date): Promise<string[]> {
  const window = supportGrantWindow({ now, hours: c.hours });
  if (!window.ok) throw new TenantAccessScriptError("Invalid hours.");
  const reason = validateSupportReason(c.reason);
  if (!reason.ok) throw new TenantAccessScriptError("Invalid reason.");
  const user = await requireActiveOperator(tx, c.email);
  await requireTenant(tx, c.tenantId);
  const agenda = await tx.agenda.findFirst({ where: { tenantId: c.tenantId, isPrimary: true }, select: { id: true } });
  if (!agenda) throw new TenantAccessScriptError("Tenant has no primary agenda.");
  // Un vigente por operador (no se puede expresar con índice: depende de now()). Se incluyen los que todavía no
  // empezaron (no debería haber: el CHECK impide pre-fechar).
  const active = await tx.supportGrant.count({ where: { userId: user.id, revokedAt: null, expiresAt: { gt: now } } });
  if (active > 0) throw new TenantAccessScriptError("Operator already has an active grant.");
  let id = "-";
  if (c.apply) {
    const created = await tx.supportGrant.create({
      data: {
        userId: user.id, tenantId: c.tenantId, mode: c.mode, reason: reason.reason,
        startsAt: window.startsAt, expiresAt: window.expiresAt,
      },
      select: { id: true },
    });
    id = created.id;
    await tx.platformAuditEvent.create({
      data: { action: "GRANT_CREATED", actorUserId: user.id, tenantId: c.tenantId, grantId: id },
    });
  }
  return [
    `${c.apply ? "applied" : "dry-run"} grant=${id} tenant=${c.tenantId} mode=${c.mode} expiresAt=${iso(window.expiresAt)}`,
  ];
}

async function supportRevoke(tx: Tx, c: Extract<Command, { name: "support-revoke" }>, now: Date): Promise<string[]> {
  const grant = await tx.supportGrant.findUnique({
    where: { id: c.grantId },
    select: { id: true, userId: true, tenantId: true, revokedAt: true, expiresAt: true },
  });
  if (!grant) throw new TenantAccessScriptError("Grant not found.");
  if (grant.revokedAt) throw new TenantAccessScriptError("Grant already revoked.");
  if (grant.expiresAt <= now) throw new TenantAccessScriptError("Grant already expired.");
  if (c.apply) {
    await tx.supportGrant.update({ where: { id: grant.id }, data: { revokedAt: now } });
    await tx.platformAuditEvent.create({
      data: { action: "GRANT_REVOKED", actorUserId: grant.userId, tenantId: grant.tenantId, grantId: grant.id },
    });
  }
  return [counts(c.apply, { grants_revoked: 1 })];
}

async function supportList(tx: Tx, c: Extract<Command, { name: "support-list" }>, now: Date): Promise<string[]> {
  if (c.tenantId) await requireTenant(tx, c.tenantId);
  const rows = await tx.supportGrant.findMany({
    where: { ...activeGrantWhere(now), operator: { revokedAt: null }, ...(c.tenantId ? { tenantId: c.tenantId } : {}) },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    select: {
      id: true, tenantId: true, mode: true, startsAt: true, expiresAt: true, reason: true,
      operator: { select: { user: { select: { email: true } } } },
    },
  });
  return [
    `support grants=${rows.length}`,
    ...rows.map((g) =>
      [g.id, g.operator.user.email, g.tenantId, g.mode, iso(g.startsAt), iso(g.expiresAt), g.reason].join("\t")),
  ];
}

async function audit(tx: Tx, c: Extract<Command, { name: "audit" }>, now: Date): Promise<string[]> {
  await requireTenant(tx, c.tenantId);
  const since = new Date(now.getTime() - c.sinceHours * 3_600_000);
  const rows = await tx.platformAuditEvent.findMany({
    where: { tenantId: c.tenantId, occurredAt: { gte: since } },
    orderBy: [{ occurredAt: "asc" }, { id: "asc" }],
    select: {
      occurredAt: true, action: true, grantId: true, requestKind: true, outcome: true, method: true, path: true,
      actor: { select: { email: true } },
    },
  });
  return [
    `audit tenant=${c.tenantId} since=${iso(since)} events=${rows.length}`,
    ...rows.map((e) => [
      iso(e.occurredAt), e.action, e.actor.email, e.grantId ?? "-", e.requestKind ?? "-", e.outcome ?? "-",
      e.method ?? "-", e.path ?? "-",
    ].join("\t")),
  ];
}

export async function run(command: Exclude<Command, { name: "help" }>, db: PrismaClient): Promise<string[]> {
  const apply = "apply" in command && command.apply;
  return db.$transaction(async (tx) => {
    // Serializa con otros escritores (legacy-memberships, otro operador) para que chequeo y escritura sean atómicos.
    // Mismo orden de tablas siempre, para no tener deadlocks entre subcomandos.
    if (apply && PLATFORM_COMMANDS.has(command.name)) {
      await tx.$executeRaw`LOCK TABLE "User", "TenantMembership", "PlatformOperator", "SupportGrant" IN SHARE ROW EXCLUSIVE MODE`;
    } else if (apply) {
      await tx.$executeRaw`LOCK TABLE "User", "TenantMembership" IN SHARE ROW EXCLUSIVE MODE`;
    }
    const [{ now }] = await tx.$queryRaw<[{ now: Date }]>`SELECT now() AS now`;
    switch (command.name) {
      case "pending":
        return pending(tx);
      case "members":
        return members(tx, command.tenantId);
      case "grant":
        return grant(tx, command);
      case "revoke":
        return revoke(tx, command);
      case "forget-pending":
        return forgetPending(tx, command);
      case "operator-grant":
        return operatorGrant(tx, command);
      case "operator-revoke":
        return operatorRevoke(tx, command, now);
      case "support-grant":
        return supportGrant(tx, command, now);
      case "support-revoke":
        return supportRevoke(tx, command, now);
      case "support-list":
        return supportList(tx, command, now);
      case "audit":
        return audit(tx, command, now);
    }
  }, { isolationLevel: apply ? "ReadCommitted" : "RepeatableRead" });
}

async function main(argv: string[]) {
  const command = parseArgs(argv);
  if (command.name === "help") {
    console.log(USAGE);
    return;
  }
  const datasourceUrl = process.env.DATABASE_URL;
  if (!datasourceUrl) throw new TenantAccessScriptError("Set DATABASE_URL explicitly.");
  const db = new PrismaClient({ datasourceUrl });
  try {
    for (const line of await run(command, db)) console.log(line);
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof TenantAccessScriptError ? error.message : "Tenant access command failed.");
    process.exitCode = 1;
  });
}
