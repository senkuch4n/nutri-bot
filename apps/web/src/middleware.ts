import { NextResponse, type NextRequest } from "next/server";
import type { Session } from "next-auth";
import { decideSupportRequest, type AccessGrant, type SupportRequestKind } from "@nutri-bot/core";
import { loadAccessFacts, recordSupportRequest } from "@nutri-bot/db/domain";
import { auth } from "@/auth";
import { createOnboardingAccessAdapter } from "@/lib/onboarding-access-adapter";
import { loadOnboardedClinic } from "@/lib/onboarding-server";
import { getPanelSubscriptionGate } from "@/lib/onboarding-subscription-gate";
import { ENABLED_TENANT_IDS } from "@/lib/tenant-context";

// HU-025 (6.3 de la SDD, opción A): puerta central por request, en runtime Node (Prisma). En cada
// request del matcher se lee la membresía en la base: revocarla corta la siguiente página, ruta API o
// server action sin esperar a que venza la sesión. El tenant no se lee nunca de la request.

/** HU-029b (§B.6.7): única ruta del panel abierta a la titular en onboarding (HU-026). Comparación exacta del
 *  pathname (la query ?mp=volver no cuenta). */
const SUBSCRIPTION_PATH = "/ajustes/suscripcion";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

/** Server action: POST con el header `next-action` (lo pone el runtime de React/Next). */
function isServerAction(req: NextRequest) {
  return req.headers.has("next-action");
}

export async function panelGate(req: NextRequest & { auth: Session | null }): Promise<Response> {
  const { pathname } = req.nextUrl;
  const isApi = pathname === "/api" || pathname.startsWith("/api/");
  // 025b-2 (6.3): una server action sin acceso pasa al handler. Todas empiezan con requireTenantContext /
  // requireOwnerContext (lo verifica guard-coverage.test.ts), que falla cerrado: devuelve el error genérico
  // con `reauth` y la UI manda a /inicio (HU 4.2), en lugar de un 401 que el cliente de React no muestra.
  // Las rutas /api/* siguen con 401 y las páginas con redirect.
  const deny = () =>
    isApi ? unauthorized() : isServerAction(req) ? NextResponse.next() : NextResponse.redirect(new URL("/inicio", req.nextUrl));

  const userId = req.auth?.userId;
  if (!userId) return deny();

  const access = await createOnboardingAccessAdapter({
    readSession: async () => ({ userId }),
    loadAccessFacts: (uid) => loadAccessFacts(uid, new Date()),
    existingEnabledTenantIds: ENABLED_TENANT_IDS,
    loadOnboardedClinic,
    getTenantSubscriptionGate: getPanelSubscriptionGate,
  }).resolve();
  if (access.kind === "onboarding" && pathname === SUBSCRIPTION_PATH) return NextResponse.next();
  if (access.kind !== "operational") {
    const reason =
      access.kind === "denied"
        ? access.reason
        : access.kind === "setup"
          ? "onboarding_setup"
          : "onboarding_pending";
    console.warn(`[auth] access_denied reason=${reason}`);
    return deny();
  }
  if (access.grant.kind === "support") {
    const kind: SupportRequestKind = isServerAction(req) ? "ACTION" : isApi ? "API" : "PAGE";
    return supportGate(req, { userId, grant: access.grant, kind, pathname });
  }
  return NextResponse.next();
}

const SUPPORT_AUDIT_UNAVAILABLE_PAGE = "No pudimos registrar el acceso de soporte. Probá de nuevo en unos minutos.";

/** 025d (16.6.1): modo soporte. El adapter ya autorizó el request (permiso vigente sobre un consultorio que
 *  opera); acá se decide qué puede hacer y se audita cada request. Si no se puede auditar, se corta (Q3).
 *  Las server actions en READ_ONLY pasan al handler: requireTenantContext("write") las rechaza y audita.
 *  Nunca se guarda query, cuerpo ni headers; en el log no van path ni ids. */
async function supportGate(
  req: NextRequest,
  p: { userId: string; grant: Extract<AccessGrant, { kind: "support" }>; kind: SupportRequestKind; pathname: string },
): Promise<Response> {
  const { userId, grant, kind, pathname } = p;
  const outcome = decideSupportRequest({ mode: grant.mode, kind, method: req.method, pathname });
  const audited = await recordSupportRequest({
    actorUserId: userId,
    tenantId: grant.tenantId,
    grantId: grant.grantId,
    kind,
    method: req.method,
    path: pathname,
    outcome,
  });
  if (!audited) {
    return kind === "PAGE"
      ? new Response(SUPPORT_AUDIT_UNAVAILABLE_PAGE, { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } })
      : NextResponse.json({ error: "support_audit_unavailable" }, { status: 503 });
  }
  if (outcome === "ALLOWED") return NextResponse.next();

  const reason = outcome === "DENIED_BLOCKED" ? "blocked" : "read_only";
  console.warn(`[support] denied reason=${reason} kind=${kind}`);
  if (kind === "PAGE") {
    const target = new URL("/", req.nextUrl);
    target.search = "";
    target.searchParams.set("soporte", reason === "blocked" ? "bloqueado" : "solo-lectura");
    return NextResponse.redirect(target);
  }
  return NextResponse.json({ error: reason === "blocked" ? "blocked_in_support" : "read_only" }, { status: 403 });
}

export default auth(panelGate);

export const config = {
  runtime: "nodejs",
  // /portal no usa el login de Google: cada página valida la sesión del paciente (patient-session.ts).
  matcher: ["/((?!numa-logo\\.png$|opengraph-image\\.png$|icon\\.png$|apple-icon\\.png$|robots\\.txt$|api/webhooks/mercadopago(?:-suscripciones)?$|api/auth|login|inicio|acerca|privacidad|portal|_next/static|_next/image|favicon.ico).*)"],
};
