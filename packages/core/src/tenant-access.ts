// HU-025: decisión pura de acceso a un consultorio. Sin base ni red: los hechos los lee
// `loadAccessFacts` (packages/db/domain/tenantAccess.ts) en cada request.

export type MembershipRole = "OWNER" | "STAFF";
export type SupportMode = "READ_ONLY" | "READ_WRITE";

/** Hechos leídos de la base para un User; null = el User no existe. */
export type AccessFacts = {
  /** User.googleSubject no nulo. */
  linked: boolean;
  /** Como mucho 2 (take: 2): alcanza para detectar ambigüedad. */
  memberships: { tenantId: string; role: MembershipRole }[];
  /** PlatformOperator con revokedAt null (025d). */
  platformOperator: boolean;
  /** Permisos vigentes del operador (take: 2); [] si no es operador activo (025d). */
  activeSupportGrants: { id: string; tenantId: string; mode: SupportMode; expiresAt: Date }[];
};

export type AccessDenial =
  | "unlinked" // sin User o sin googleSubject
  | "no_membership" // identidad pendiente
  | "multiple_memberships" // D7
  | "tenant_not_enabled" // candado transitorio: tenant fuera de enabledTenantIds
  | "support_no_grant" // operador de plataforma sin permiso vigente
  | "support_multiple_grants"; // defensa: el script impide >1 vigente

export type AccessGrant =
  | { kind: "member"; tenantId: string; role: MembershipRole }
  | { kind: "support"; tenantId: string; grantId: string; mode: SupportMode; expiresAt: Date };

export type AccessDecision = { ok: true; grant: AccessGrant } | { ok: false; reason: AccessDenial };

/** Precedencia (sin cambios para miembros):
 *  1. sin facts o !linked → unlinked
 *  2. >1 membresía → multiple_memberships; 1 membresía → member (rol desconocido → no_membership; enabled)
 *  3. sin membresía y !platformOperator → no_membership
 *  4. sin membresía y platformOperator (025d):
 *     - 0 grants → support_no_grant; >1 → support_multiple_grants
 *     - mode distinto de READ_ONLY/READ_WRITE (defensa) → support_no_grant
 *     - opts.enabledTenantIds definido y no incluye grant.tenantId → tenant_not_enabled
 *     - si no: { ok: true, grant: { kind: "support", tenantId, grantId: id, mode, expiresAt } }
 *  La vigencia (startsAt ≤ now < expiresAt, revokedAt null, operador no revocado) la filtra loadAccessFacts.
 *  El tenant del soporte sale solo del grant leído en la base: nada del request lo elige. */
export function decideTenantAccess(
  facts: AccessFacts | null,
  opts?: { enabledTenantIds?: readonly string[] },
): AccessDecision {
  if (!facts || !facts.linked) return { ok: false, reason: "unlinked" };
  const { memberships } = facts;
  const enabled = opts?.enabledTenantIds;
  if (memberships.length > 1) return { ok: false, reason: "multiple_memberships" };
  const [membership] = memberships;
  if (membership) {
    if (membership.role !== "OWNER" && membership.role !== "STAFF") {
      // Defensa ante un rol desconocido que llegue desde la base: sin acceso.
      return { ok: false, reason: "no_membership" };
    }
    if (enabled && !enabled.includes(membership.tenantId)) {
      return { ok: false, reason: "tenant_not_enabled" };
    }
    return { ok: true, grant: { kind: "member", tenantId: membership.tenantId, role: membership.role } };
  }
  if (facts.platformOperator !== true) return { ok: false, reason: "no_membership" };
  const grants = facts.activeSupportGrants;
  if (grants.length > 1) return { ok: false, reason: "support_multiple_grants" };
  const [grant] = grants;
  if (!grant) return { ok: false, reason: "support_no_grant" };
  if (grant.mode !== "READ_ONLY" && grant.mode !== "READ_WRITE") {
    // Defensa ante un modo desconocido que llegue desde la base: sin acceso.
    return { ok: false, reason: "support_no_grant" };
  }
  if (enabled && !enabled.includes(grant.tenantId)) {
    return { ok: false, reason: "tenant_not_enabled" };
  }
  return {
    ok: true,
    grant: { kind: "support", tenantId: grant.tenantId, grantId: grant.id, mode: grant.mode, expiresAt: grant.expiresAt },
  };
}

/** trim + toLowerCase. Misma regla que legacy-memberships.ts (HU-024). */
export function canonicalEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** GET que escriben aunque sean navegación (lista cerrada). */
const MUTATING_GET_PATHS: readonly string[] = ["/api/mercadopago/oauth/callback", "/api/google-calendar/oauth/callback"];

function trimTrailingSlashes(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/** 025a: ¿la request modifica algo? Server action (header next-action), método distinto de GET/HEAD,
 *  o una ruta GET que escribe (lista cerrada: callbacks OAuth de Mercado Pago y Google Calendar). */
export function isMutatingPanelRequest(r: { method: string; pathname: string; isServerAction: boolean }): boolean {
  if (r.isServerAction) return true;
  const method = r.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return true;
  return MUTATING_GET_PATHS.includes(trimTrailingSlashes(r.pathname));
}

/** C1. */
export const SUPPORT_GRANT_DEFAULT_HOURS = 24;
export const SUPPORT_GRANT_MAX_HOURS = 168;

/** 025d: hours entero en [1, 168]; startsAt = now; expiresAt = now + hours. */
export function supportGrantWindow(p: { now: Date; hours: number }):
  { ok: true; startsAt: Date; expiresAt: Date } | { ok: false; reason: "invalid_hours" } {
  const { now, hours } = p;
  if (!Number.isInteger(hours) || hours < 1 || hours > SUPPORT_GRANT_MAX_HOURS || Number.isNaN(now.getTime())) {
    return { ok: false, reason: "invalid_hours" };
  }
  return { ok: true, startsAt: new Date(now.getTime()), expiresAt: new Date(now.getTime() + hours * 3_600_000) };
}

/** 025d: motivo del permiso. trim; 3..200 caracteres; sin \r ni \n. Misma regla que el CHECK. */
export function validateSupportReason(raw: string): { ok: true; reason: string } | { ok: false; reason: "invalid_reason" } {
  if (typeof raw !== "string" || /[\r\n]/.test(raw)) return { ok: false, reason: "invalid_reason" };
  const reason = raw.trim();
  if (reason.length < 3 || reason.length > 200) return { ok: false, reason: "invalid_reason" };
  return { ok: true, reason };
}

const AUDIT_PATH_MAX = 300;

/** 025d: pathname sin query ni fragmento (acepta URL completa o path; el de nextUrl ya viene percent-encoded),
 *  máx. 300 (trunca), siempre empieza con "/", sin espacios. Nunca devuelve "?" ni "#". */
export function auditPath(pathnameOrUrl: string): string {
  let path = typeof pathnameOrUrl === "string" ? pathnameOrUrl : "";
  const scheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.exec(path);
  if (scheme) {
    const rest = path.slice(scheme[0].length);
    const slash = rest.search(/[/?#]/);
    path = slash === -1 ? "/" : rest.slice(slash);
  }
  path = path.split(/[?#]/, 1)[0] ?? "";
  path = path.replace(/\s+/g, "");
  if (!path.startsWith("/")) path = `/${path}`;
  return path.slice(0, AUDIT_PATH_MAX);
}

/** C2: vedadas en modo soporte aunque sea READ_WRITE (además de lo owner-only, que ya rechaza requireOwnerContext). */
export const SUPPORT_BLOCKED_PATH_PREFIXES: readonly string[] = [
  "/ajustes/whatsapp",
  "/api/professional/signature",
  "/api/mercadopago/oauth",
  "/api/google-calendar/oauth",
];

/** Coincidencia por segmento: "/ajustes/whatsapp" y "/ajustes/whatsapp/x" sí; "/ajustes/whatsappx" no.
 *  Normaliza barras finales; mayúsculas no (Next distingue mayúsculas). */
export function isSupportBlockedPath(pathname: string): boolean {
  const path = trimTrailingSlashes(pathname.replace(/\/{2,}/g, "/"));
  return SUPPORT_BLOCKED_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export type SupportRequestKind = "PAGE" | "ACTION" | "API";
type SupportRequestOutcome = "ALLOWED" | "DENIED_READ_ONLY" | "DENIED_BLOCKED";

/** 025d: decisión pura del middleware para un request de soporte ya autorizado por el adapter.
 *  - blocked si isSupportBlockedPath (cualquier modo) → DENIED_BLOCKED
 *  - READ_ONLY y kind !== "ACTION" y isMutatingPanelRequest → DENIED_READ_ONLY
 *  - si no → ALLOWED (las server actions en READ_ONLY pasan al handler: requireTenantContext("write") decide)
 *  Un modo desconocido se trata como READ_ONLY (falla cerrado). */
export function decideSupportRequest(r: {
  mode: SupportMode; kind: SupportRequestKind; method: string; pathname: string;
}): SupportRequestOutcome {
  if (isSupportBlockedPath(r.pathname)) return "DENIED_BLOCKED";
  if (r.mode !== "READ_WRITE" && r.kind !== "ACTION"
    && isMutatingPanelRequest({ method: r.method, pathname: r.pathname, isServerAction: false })) {
    return "DENIED_READ_ONLY";
  }
  return "ALLOWED";
}

/** 025b (7.2.1): resultado de "Quitar acceso" en Ajustes → Equipo. */
export type RemoveMemberCheck = { ok: true } | { ok: false; reason: "not_owner" | "self" | "last_owner" | "not_member" };

/** 025b (7.2.1, D4, C5): reglas de "Quitar acceso".
 *  - Solo una OWNER quita (STAFF o soporte, `role: null` → not_owner).
 *  - El objetivo tiene que ser miembro de este consultorio (null = otro consultorio o inventado → not_member).
 *  - Nadie se quita a sí misma (self).
 *  - No se quita a la última OWNER (last_owner), aunque la UI no lo permita: defensa en profundidad para el
 *    script y para dos OWNER quitándose a la vez (el lock de la transacción serializa).
 *  - Una OWNER puede quitar a otra OWNER (C5). */
export function canRemoveMember(p: {
  actor: { userId: string; role: MembershipRole | null };
  target: { userId: string; role: MembershipRole } | null;
  ownerCount: number;
}): RemoveMemberCheck {
  if (p.actor.role !== "OWNER") return { ok: false, reason: "not_owner" };
  if (!p.target) return { ok: false, reason: "not_member" };
  if (p.target.userId === p.actor.userId) return { ok: false, reason: "self" };
  if (p.target.role === "OWNER" && p.ownerCount <= 1) return { ok: false, reason: "last_owner" };
  return { ok: true };
}
