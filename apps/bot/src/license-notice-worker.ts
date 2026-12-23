import type { runTenantLicenseNoticeEmails, TenantLicenseNoticeEmailCounts } from "@nutri-bot/db/domain";
import { createLicenseNoticeMailer } from "./license-notice-mailer";

function regularizationLink(publicUrl: string | undefined): string | null {
  const base = publicUrl?.trim();
  // Reject ambiguous input that the URL parser could repair into a different host.
  if (!base || !/^https:\/\/[^/?#]+/i.test(base) || /[\s\\\x00-\x1f\x7f]/.test(base)) return null;
  try {
    const url = new URL(base);
    if (url.username || url.password) return null;
    return new URL("/ajustes/suscripcion", url.origin).href;
  } catch {
    return null;
  }
}

export function createLicenseNoticeWorker(
  sweep: typeof runTenantLicenseNoticeEmails,
  logError: (message: string) => void,
  env: NodeJS.ProcessEnv = process.env,
  request?: typeof fetch,
): () => Promise<void> {
  let running = false;
  let after: TenantLicenseNoticeEmailCounts["nextCursor"] = null;
  return async () => {
    if (running) return;
    const link = regularizationLink(env.AUTH_URL);
    if (!link) return;
    const send = createLicenseNoticeMailer(env, request);
    if (!send) return;

    running = true;
    try {
      // One bounded DB page per tick; resume at the next owner even if earlier owners need retries.
      const result = await sweep(new Date(), send, { regularizationLink: link, ...(after ? { after } : {}) });
      after = result.nextCursor;
      if (result.misconfigured) logError("Resend rechazó la clave o el remitente de los avisos de licencia");
    } catch {
      logError("Error enviando avisos de licencia");
    } finally {
      running = false;
    }
  };
}
