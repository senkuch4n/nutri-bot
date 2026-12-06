import { resolveTenantLicense, type TenantLicenseFacts } from "./tenant-license";

export type TenantLicenseNotice = {
  kind: "EXPIRES_72H" | "EXPIRES_48H" | "EXPIRES_24H" | "RENEWAL_REJECTED" | "SUSPENDED";
  effectiveAt: Date;
};

const thresholds = [[24, "EXPIRES_24H"], [48, "EXPIRES_48H"], [72, "EXPIRES_72H"]] as const;
const HOUR_MS = 3_600_000;

export function pickTenantLicenseNotices(facts: TenantLicenseFacts, at: Date): TenantLicenseNotice[] {
  const notices: TenantLicenseNotice[] = [];
  const trialEndsAt = facts.status === "CANCELED" ? null : facts.trialEndsAt;
  const coverageEnd = Math.max(facts.paidUntil?.getTime() ?? -Infinity, trialEndsAt?.getTime() ?? -Infinity);
  const rejectedAt = facts.status !== "CANCELED" && facts.renewalRejectedAt && facts.renewalRejectedAt <= at
    ? facts.renewalRejectedAt
    : null;

  let accessEnd = coverageEnd;
  if (rejectedAt) {
    notices.push({ kind: "RENEWAL_REJECTED", effectiveAt: rejectedAt });
    // Check the existing policy once both coverage and the rejection have taken effect.
    // Grace may extend coverage, but cannot shorten it or restart on a later sweep.
    const afterCoverage = new Date(Math.max(coverageEnd, rejectedAt.getTime()));
    const license = resolveTenantLicense(facts, afterCoverage);
    if (license.mode === "full" && license.reason === "grace") accessEnd = license.endsAt.getTime();
  }

  if (Number.isFinite(accessEnd) && at.getTime() >= accessEnd) {
    notices.push({ kind: "SUSPENDED", effectiveAt: new Date(accessEnd) });
  } else if (at.getTime() < coverageEnd) {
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
        subject: "Se rechazó el pago de tu renovación",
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
