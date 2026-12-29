import { getLicenseNoticeBanner } from "@/components/shell/license-notice-banner";
import { PanelShell } from "@/components/shell/panel-shell";
import { SupportModeBanner } from "@/components/shell/support-mode-banner";
import { getSupportBannerData } from "@/lib/shell";
import { requirePageContext } from "@/lib/tenant-context";

export default async function PanelLayout({
  children,
  ajustes,
}: {
  children: React.ReactNode;
  /** Ajustes, en un modal encima de la pantalla abierta (slot `@ajustes`). */
  ajustes: React.ReactNode;
}) {
  // HU-025: sin contexto de consultorio (sin sesión, sin membresía, revocada) → /inicio.
  const ctx = await requirePageContext();
  // 025d (9.3): en modo soporte, la franja arriba de todo el panel.
  const [support, licenseNotice] = await Promise.all([getSupportBannerData(ctx), getLicenseNoticeBanner(ctx)]);
  return (
    <PanelShell
      tenantId={ctx.tenantId}
      supportBanner={support ? <SupportModeBanner {...support} /> : undefined}
      licenseNotice={licenseNotice}
    >
      {children}
      {ajustes}
    </PanelShell>
  );
}
