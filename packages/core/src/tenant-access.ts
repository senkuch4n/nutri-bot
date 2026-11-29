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
const MUTATING_GET_PATHS: readonly string[] = ["/api/mercadopago/oauth/callback"];

/** 025a: ¿la request modifica algo? Server action (header next-action), método distinto de GET/HEAD,
 *  o una ruta GET que escribe (lista cerrada: "/api/mercadopago/oauth/callback"). */
export function isMutatingPanelRequest(r: { method: string; pathname: string; isServerAction: boolean }): boolean {
  if (r.isServerAction) return true;
  const method = r.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD") return true;
  const path = r.pathname.length > 1 ? r.pathname.replace(/\/+$/, "") : r.pathname;
  return MUTATING_GET_PATHS.includes(path);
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
