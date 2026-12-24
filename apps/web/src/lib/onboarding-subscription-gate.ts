import "server-only";

// HU-029b (§B.6.7 punto 5, anexo de la SDD): el gate real de la suscripción de Arzium reemplaza el stub de
// HU-026. Con el cobro apagado (ARZIUM_SUBSCRIPTIONS_ENABLED ≠ "true") devuelve "not_required" y la titular
// en onboarding pasa a operativa (decisión de Joel); "verified" solo después de verificar la preapproval en MP.
// Si la base falla, tira: resolveOnboardingSubscriptionAccess lo trata como "pending".
import { getTenantSubscriptionGate, hasVerifiedTenantEnrollment } from "@nutri-bot/db/domain";
import type { GetTenantSubscriptionGate } from "./onboarding-subscription-access";

export { getTenantSubscriptionGate };

/** HU-030: a previously authorized clinic keeps panel context even if its current subscription is
 * canceled or replaced. This only opens the context; write guards still check current coverage. */
export const getPanelSubscriptionGate: GetTenantSubscriptionGate = async (tenantId) => {
  const status = await getTenantSubscriptionGate(tenantId);
  return status === "pending" && await hasVerifiedTenantEnrollment(tenantId) ? "verified" : status;
};
