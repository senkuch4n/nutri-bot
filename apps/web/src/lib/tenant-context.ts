import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { type AccessDenial, type AccessGrant } from "@nutri-bot/core";
import { prisma } from "@nutri-bot/db";
import { LEGACY_TENANT_ID, TenantScopeError, getTenantAccess as getTenantLicense, loadAccessFacts, recordSupportRequest, resolvePrimaryAgenda } from "@nutri-bot/db/domain";
import { auth } from "@/auth";
import { createOnboardingAccessAdapter } from "./onboarding-access-adapter";
import { tenantProfessionalWhere } from "./tenant-professional";
import { loadOnboardedClinic } from "./onboarding-server";
import { getPanelSubscriptionGate } from "./onboarding-subscription-gate";

// HU-025 (4.5 de la SDD): el consultorio de cada request de servidor sale de acá, nunca del cliente.
// Se lee la sesión (solo `userId`), los hechos de acceso en la base y la agenda principal del tenant.
// Nada de este archivo lee query, body, cookies propias ni headers: el tenant no viaja en la request.

export type TenantContext = {
  userId: string;
  tenantId: string;
  agendaId: string;
  professionalId: number;
  access: AccessGrant; // { kind: "member", role } | { kind: "support", grantId, mode, expiresAt }
};

export type TenantAccessResult =
  | { ok: true; ctx: TenantContext }
  | { ok: false; reason: AccessDenial | "unauthenticated"; email: string | null }
  | { ok: false; reason: "onboarding_setup"; clinicName: string; timeZone: string; email: string | null }
  | {
      ok: false;
      reason: "onboarding_pending";
      clinicName: string;
      email: string | null;
      /** HU-029b (§B.6.7): para la puerta de /ajustes/suscripcion (getSubscriptionAccess). */
      userId: string;
      tenantId: string;
      timeZone: string;
    };

/** Candado transitorio (025a–025c): consultorios existentes que operan sin pasar por el alta nueva. */
export const ENABLED_TENANT_IDS: readonly string[] = [LEGACY_TENANT_ID];

/** React cache(): una lectura de membresía por request de servidor (entre requests no hay cache).
 *  auth() → session.userId → loadAccessFacts → onboarding/suscripción → agenda principal. */
export const getTenantAccess: () => Promise<TenantAccessResult> = cache(async (): Promise<TenantAccessResult> => {
  const session = await auth();
  if (!session) return { ok: false, reason: "unauthenticated", email: null };
  const email = session.user?.email ?? null;

  // Sin userId: conflicto de identidad en el login o JWT anterior a HU-025 (hay que volver a entrar).
  const userId = session.userId;
  if (!userId) return { ok: false, reason: "unlinked", email };

  const access = await createOnboardingAccessAdapter({
    readSession: async () => ({ userId }),
    loadAccessFacts: (uid) => loadAccessFacts(uid, new Date()),
    existingEnabledTenantIds: ENABLED_TENANT_IDS,
    loadOnboardedClinic,
    getTenantSubscriptionGate: getPanelSubscriptionGate,
  }).resolve();

  if (access.kind === "setup") {
    return { ok: false, reason: "onboarding_setup", clinicName: access.clinicName, timeZone: access.timeZone, email };
  }
  if (access.kind === "onboarding") {
    return {
      ok: false,
      reason: "onboarding_pending",
      clinicName: access.clinicName,
      email,
      userId,
      tenantId: access.tenantId,
      timeZone: access.timeZone,
    };
  }
  if (access.kind === "denied") {
    const reason = access.reason === "subscription_pending" ? "tenant_not_enabled" : access.reason;
    return { ok: false, reason, email };
  }

  const { tenantId } = access.grant;
  // HU-025b-2: la misma resolución de agenda principal que usa el dominio (tenantScope.resolvePrimaryAgenda,
  // la base de resolveTenantSchedulingContext): índice parcial único y profesional del mismo tenant por FK
  // compuesta. Se usa la primitiva porque el contexto necesita también professionalId.
  let primary: { scope: { agendaId: string }; professionalId: number };
  try {
    primary = await resolvePrimaryAgenda(prisma, tenantId, { id: true } as const);
  } catch (error) {
    if (!(error instanceof TenantScopeError)) throw error;
    // Un consultorio sin agenda principal no se puede operar: sin contexto, como un tenant no habilitado.
    console.error("[auth] tenant_scope_missing");
    return { ok: false, reason: "tenant_not_enabled", email };
  }

  return {
    ok: true,
    ctx: { userId, tenantId, agendaId: primary.scope.agendaId, professionalId: primary.professionalId, access: access.grant },
  };
});

export async function getTenantContext(): Promise<TenantContext | null> {
  const result = await getTenantAccess();
  return result.ok ? result.ctx : null;
}

export type TenantAccessErrorCode = "no_context" | "read_only" | "owner_only" | "blocked_in_support";

export class TenantAccessError extends Error {
  readonly code: TenantAccessErrorCode;
  constructor(code: TenantAccessErrorCode) {
    super(`tenant_access:${code}`);
    this.name = "TenantAccessError";
    this.code = code;
  }
}

/** 025d: deja en la auditoría el rechazo de un soporte en el handler (además de la fila ACTION/ALLOWED que
 *  escribió el middleware). Sin path: este archivo no lee la request. Si la auditoría falla igual se rechaza. */
async function auditSupportDenial(ctx: TenantContext, outcome: "DENIED_READ_ONLY" | "DENIED_BLOCKED"): Promise<void> {
  if (ctx.access.kind !== "support") return;
  await recordSupportRequest({
    actorUserId: ctx.userId,
    tenantId: ctx.tenantId,
    grantId: ctx.access.grantId,
    kind: "ACTION",
    method: "POST",
    path: null,
    outcome,
  });
}

/** HU-030: usa solo el tenant del contexto validado. Se vuelve a consultar en cada operación
 *  para que un vencimiento o un pago verificado no dependan de renovar la sesión. */
async function requireWritableLicense(ctx: TenantContext): Promise<void> {
  const license = await getTenantLicense(ctx.tenantId, new Date());
  if (license.mode === "read_only") throw new TenantAccessError("read_only");
}

/** "any" deja pasar a un consultorio suspendido. Solo para lo que reduce acceso o actividad (quitar a
 *  alguien del equipo, desconectar una cuenta, pausar el bot): agregar, conectar y editar usan "operating". */
export type LicenseRequirement = "operating" | "any";

/** Server actions y rutas API. "write" (default) exige licencia operativa y rechaza el soporte
 *  READ_ONLY con "read_only" y auditoría (DENIED_READ_ONLY). */
export async function requireTenantContext(
  mode: "read" | "write" = "write", license: LicenseRequirement = "operating",
): Promise<TenantContext> {
  const ctx = await getTenantContext();
  if (!ctx) throw new TenantAccessError("no_context");
  if (mode === "write" && ctx.access.kind === "support" && ctx.access.mode !== "READ_WRITE") {
    // Un modo desconocido se trata como solo lectura (falla cerrado).
    await auditSupportDenial(ctx, "DENIED_READ_ONLY");
    throw new TenantAccessError("read_only");
  }
  if (mode === "write" && license === "operating") await requireWritableLicense(ctx);
  return ctx;
}

/** Operaciones de Equipo, Mercado Pago del consultorio y Google Calendar. Licencia operativa y miembro
 *  OWNER; soporte nunca (DENIED_BLOCKED). Para regularizar la licencia, usar las guardas de suscripción. */
export async function requireOwnerContext(license: LicenseRequirement = "operating"): Promise<TenantContext> {
  const ctx = await getTenantContext();
  if (!ctx) throw new TenantAccessError("no_context");
  if (ctx.access.kind === "support") {
    await auditSupportDenial(ctx, "DENIED_BLOCKED");
    throw new TenantAccessError("owner_only");
  }
  if (ctx.access.kind !== "member" || ctx.access.role !== "OWNER") throw new TenantAccessError("owner_only");
  if (license === "operating") await requireWritableLicense(ctx);
  return ctx;
}

/** 025d (Δ6): cualquier miembro (OWNER o STAFF), nunca soporte (se audita DENIED_BLOCKED y tira
 *  "blocked_in_support"). mode "write" igual que requireTenantContext. Consume: ajustes/signature-actions.ts. */
export async function requireMemberContext(mode: "read" | "write" = "write"): Promise<TenantContext> {
  const ctx = await getTenantContext();
  if (!ctx) throw new TenantAccessError("no_context");
  if (ctx.access.kind !== "member") {
    await auditSupportDenial(ctx, "DENIED_BLOCKED");
    throw new TenantAccessError("blocked_in_support");
  }
  if (mode === "write") await requireWritableLicense(ctx);
  return ctx;
}

/** Server components: redirect("/inicio") si no hay contexto. */
export async function requirePageContext(): Promise<TenantContext> {
  const ctx = await getTenantContext();
  if (!ctx) redirect("/inicio");
  return ctx;
}

// ---------------------------------------------------------------------------
// HU-029b (§B.6.7): la única puerta de /ajustes/suscripcion (grupo de rutas `(suscripcion)`).
// Deja pasar a la OWNER en onboarding (alta completa, suscripción pendiente, HU-026) sin abrirle el resto
// del panel: requirePageContext / requireOwnerContext / requireTenantContext no cambian.
// ---------------------------------------------------------------------------

export type SubscriptionContext = {
  userId: string;
  tenantId: string;
  /** member OWNER (operativa u onboarding). Soporte nunca. */
  isOwner: boolean;
  /** true = OWNER con el alta completa y la suscripción pendiente (HU-026). */
  onboarding: boolean;
  /** Operativa: la de la profesional de la agenda principal; onboarding: la del consultorio. */
  timeZone: string;
  /** 025d: modo del grant cuando el acceso es de soporte (null/ausente = miembro). */
  supportMode?: "READ_ONLY" | "READ_WRITE" | null;
};

const DEFAULT_TIME_ZONE = "America/Argentina/Buenos_Aires";

/** Sobre getTenantAccess() (cacheado). ok → contexto operativo; "onboarding_pending" → onboarding; cualquier
 *  otro (incluido "onboarding_setup" y STAFF con suscripción pendiente) → null. */
export async function getSubscriptionAccess(): Promise<SubscriptionContext | null> {
  const access = await getTenantAccess();
  if (access.ok) {
    const { ctx } = access;
    const pro = await prisma.professional.findUnique({ where: tenantProfessionalWhere(ctx), select: { timezone: true } });
    return {
      userId: ctx.userId,
      tenantId: ctx.tenantId,
      isOwner: ctx.access.kind === "member" && ctx.access.role === "OWNER",
      onboarding: false,
      timeZone: pro?.timezone ?? DEFAULT_TIME_ZONE,
      supportMode: ctx.access.kind === "support" ? ctx.access.mode : null,
    };
  }
  if (access.reason === "onboarding_pending") {
    return { userId: access.userId, tenantId: access.tenantId, isOwner: true, onboarding: true, timeZone: access.timeZone };
  }
  return null;
}

/** Server components de (suscripcion): redirect("/inicio") si no hay acceso. */
export async function requireSubscriptionPageContext(): Promise<SubscriptionContext> {
  const ctx = await getSubscriptionAccess();
  if (!ctx) redirect("/inicio");
  return ctx;
}

/** Acciones start/continue/cancel: sin acceso → no_context; STAFF o soporte → owner_only. */
export async function requireSubscriptionOwnerContext(): Promise<SubscriptionContext> {
  const ctx = await getSubscriptionAccess();
  if (!ctx) throw new TenantAccessError("no_context");
  if (!ctx.isOwner) throw new TenantAccessError("owner_only");
  return ctx;
}

/** Acción refresh (STAFF operativa también: solo lectura de hechos). */
export async function requireSubscriptionReadContext(): Promise<SubscriptionContext> {
  const ctx = await getSubscriptionAccess();
  if (!ctx) throw new TenantAccessError("no_context");
  return ctx;
}
