import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { describeTenantLicenseNotice, type TenantLicenseNotice } from "@nutri-bot/core";
import { listCurrentOwnerLicenseNotices } from "@nutri-bot/db/domain";
import type { TenantContext } from "@/lib/tenant-context";

/** A failed notice read must not block the panel or subscription regularization. */
export async function getLicenseNoticeBanner(ctx: TenantContext) {
  if (ctx.access.kind !== "member" || ctx.access.role !== "OWNER" || !ctx.userId) return null;

  let notices: TenantLicenseNotice[];
  try {
    notices = await listCurrentOwnerLicenseNotices(ctx.tenantId, ctx.userId, new Date());
  } catch {
    return null;
  }
  if (!notices.length) return null;

  return (
    <div role="status" className="mb-6 flex items-start gap-2.5 rounded-lg bg-warning-muted px-4 py-2 text-callout text-warning more-contrast:border more-contrast:border-warning">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={2} aria-hidden />
      <div className="min-w-0 space-y-2">
        {notices.map((notice) => {
          const { subject, message } = describeTenantLicenseNotice(notice);
          return (
            <p key={notice.kind} className="text-pretty">
              <strong className="text-foreground">{subject}</strong>{" "}{message}
            </p>
          );
        })}
        <Link href="/ajustes/suscripcion" className="inline-block font-semibold underline underline-offset-2">
          Ver suscripción
        </Link>
      </div>
    </div>
  );
}
