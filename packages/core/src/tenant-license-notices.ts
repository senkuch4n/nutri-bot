import { tenantSuspendedAt, type TenantLicenseFacts } from "./tenant-license";

export type TenantLicenseNotice = {
  kind: "EXPIRES_72H" | "EXPIRES_48H" | "EXPIRES_24H" | "RENEWAL_REJECTED" | "SUSPENDED";
  effectiveAt: Date;
};

const thresholds = [[24, "EXPIRES_24H"], [48, "EXPIRES_48H"], [72, "EXPIRES_72H"]] as const;
const HOUR_MS = 3_600_000;

/** Expiry warnings are only for who has to act: a clinic on trial or one that canceled. A subscription that
 *  renews automatically hears about a rejection or a suspension. */
export function pickTenantLicenseNotices(facts: TenantLicenseFacts, at: Date): TenantLicenseNotice[] {
  const notices: TenantLicenseNotice[] = [];
  if (facts.status !== "CANCELED" && facts.renewalRejectedAt && facts.renewalRejectedAt <= at) {
    notices.push({ kind: "RENEWAL_REJECTED", effectiveAt: facts.renewalRejectedAt });
  }

  const suspendedAt = tenantSuspendedAt(facts, at);
  if (suspendedAt) return [...notices, { kind: "SUSPENDED", effectiveAt: suspendedAt }];

  const paidEnd = facts.paidUntil?.getTime() ?? -Infinity;
  const trialEnd = facts.trialEndsAt?.getTime() ?? -Infinity;
  const coverageEnd = Math.max(paidEnd, trialEnd);
  if ((facts.status === "CANCELED" || trialEnd > paidEnd) && at.getTime() < coverageEnd) {
    for (const [hours, kind] of thresholds) {
      const effectiveAt = new Date(coverageEnd - hours * HOUR_MS);
      if (at >= effectiveAt) {
        notices.push({ kind, effectiveAt });
        break;
      }
    }
  }
  return notices;
}

export function describeTenantLicenseNotice({ kind }: TenantLicenseNotice): { subject: string; message: string } {
  switch (kind) {
    case "RENEWAL_REJECTED":
      return {
        subject: "Se rechazó el pago de tu suscripción",
        message: "Podés consultar el estado de tu suscripción y regularizar el pago desde el panel.",
      };
    case "SUSPENDED":
      return {
        subject: "Tu licencia está suspendida",
        message: "El panel quedó en modo de solo lectura. Podés consultar tus datos y regularizar la suscripción desde el panel.",
      };
    default:
      return {
        subject: `Tu licencia vence en las próximas ${{ EXPIRES_24H: 24, EXPIRES_48H: 48, EXPIRES_72H: 72 }[kind]} horas`,
        message: "Revisá el estado de tu suscripción en el panel para evitar interrupciones.",
      };
  }
}
