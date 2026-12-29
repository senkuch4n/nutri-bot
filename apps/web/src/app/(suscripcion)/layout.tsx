import { ConfirmProvider } from "@/components/confirm";
import { Wordmark } from "@/components/brand";
import { Toaster } from "@/components/primitives/sonner";
import { getLicenseNoticeBanner } from "@/components/shell/license-notice-banner";
import { PanelShell } from "@/components/shell/panel-shell";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { SupportModeBanner } from "@/components/shell/support-mode-banner";
import { getSupportBannerData } from "@/lib/shell";
import { getTenantAccess, requireSubscriptionPageContext } from "@/lib/tenant-context";

/**
 * HU-029b (§B.6.7 punto 4): layout de /ajustes/suscripcion. Operativa → el mismo shell del panel. OWNER en
 * onboarding (HU-026: alta completa, suscripción pendiente) → layout mínimo, sin sidebar ni datos del bot:
 * del panel solo puede usar esta pantalla.
 */
export default async function SubscriptionLayout({ children }: { children: React.ReactNode }) {
  const sctx = await requireSubscriptionPageContext();
  const access = await getTenantAccess(); // cacheado por request
  if (!sctx.onboarding) {
    // 025d (9.3): un soporte operativo también ve la franja acá (nunca llega en onboarding).
    const [support, licenseNotice] = access.ok
      ? await Promise.all([getSupportBannerData(access.ctx), getLicenseNoticeBanner(access.ctx)])
      : [null, null];
    return (
      <PanelShell
        tenantId={sctx.tenantId}
        supportBanner={support ? <SupportModeBanner {...support} /> : undefined}
        licenseNotice={licenseNotice}
      >
        {children}
      </PanelShell>
    );
  }

  const clinicName = !access.ok && access.reason === "onboarding_pending" ? access.clinicName : null;
  return (
    <ConfirmProvider>
      <div className="min-h-[100dvh] bg-grouped">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-background focus:px-3 focus:py-2 focus:text-callout focus:shadow-float"
        >
          Saltar al contenido
        </a>
        <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 px-6 pt-6">
          <div className="min-w-0">
            <Wordmark />
            {clinicName ? <p className="mt-1 truncate text-footnote text-muted-foreground">{clinicName}</p> : null}
          </div>
          <SignOutButton />
        </header>
        <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-3xl px-6 py-8 focus-visible:outline-none">
          {children}
        </main>
      </div>
      <Toaster position="bottom-right" />
    </ConfirmProvider>
  );
}
