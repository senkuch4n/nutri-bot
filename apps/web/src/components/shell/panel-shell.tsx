import { cookies } from "next/headers";
import { auth } from "@/auth";
import { ConfirmProvider } from "@/components/confirm";
import { PendingUnloadGuard } from "@/components/pending-unload-guard";
import { Toaster } from "@/components/primitives/sonner";
import { TooltipProvider } from "@/components/primitives/tooltip";
import { AppSidebar } from "@/components/shell/app-sidebar";
import { MobileTopbar } from "@/components/shell/mobile-topbar";
import { SIDEBAR_COOKIE } from "@/components/shell/nav-config";
import { PanelThemeProvider } from "@/components/shell/panel-theme";
import { SignOutButton } from "@/components/shell/sign-out-button";
import { PANEL_THEME_COOKIE, parsePanelTheme } from "@/lib/panel-theme";
import { getBotShellStatus, getPendingInquiryCount } from "@/lib/shell";

/** HU-029b (§B.6.7 punto 4): cuerpo del layout del panel (sidebar, topbar, toasts, confirm), extraído para
 *  usarlo también en `(suscripcion)/layout.tsx` sin duplicarlo. El tenant lo resuelve quien llama (siempre
 *  del servidor, nunca del cliente); el HTML es el mismo que tenía `(panel)/layout.tsx`. */
export async function PanelShell({
  tenantId,
  supportBanner,
  licenseNotice,
  children,
}: {
  tenantId: string;
  /** 025d (9.3): franja del modo soporte. Con franja, el shell va en un marco de alto fijo debajo de ella, así
   *  ni la sidebar (desktop) ni la topbar sticky (celular) la tapan. Sin franja, el HTML no cambia. */
  supportBanner?: React.ReactNode;
  licenseNotice?: React.ReactNode;
  children: React.ReactNode;
}) {
  const session = await auth();

  // El estado del bot se calcula en cada render del layout: en navegación cliente puede quedar
  // desactualizado hasta recargar (aceptado, ver SDD O3).
  const [botStatus, pendingInquiries, cookieStore] = await Promise.all([
    getBotShellStatus(tenantId),
    getPendingInquiryCount(tenantId),
    cookies(),
  ]);
  const badges = { pendingInquiries };
  const collapsed = cookieStore.get(SIDEBAR_COOKIE)?.value === "collapsed";
  const theme = parsePanelTheme(cookieStore.get(PANEL_THEME_COOKIE)?.value);
  const email = session?.user?.email;
  // La tarjeta es de quien inició sesión: puede ser alguien del equipo o soporte, no la profesional.
  const accountName = session?.user?.name?.trim() || email || null;
  const account = <SignOutButton />;

  const shell = (
    <AppSidebar
      initialCollapsed={collapsed}
      accountName={accountName}
      email={email}
      botStatus={botStatus}
      account={account}
      badges={badges}
    >
      <MobileTopbar
        accountName={accountName}
        email={email}
        botStatus={botStatus}
        account={account}
        badges={badges}
      />
      <main
        id="contenido"
        tabIndex={-1}
        className="mx-auto w-full max-w-screen-2xl px-6 py-8 focus-visible:outline-none lg:px-10"
      >
        {licenseNotice}
        {children}
      </main>
    </AppSidebar>
  );

  return (
    <PanelThemeProvider initial={theme}>
      <TooltipProvider delayDuration={300}>
        <ConfirmProvider>
          <a
            href="#contenido"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-background focus:px-3 focus:py-2 focus:text-callout focus:shadow-float"
          >
            Saltar al contenido
          </a>
          {supportBanner ? (
            <div className="flex h-dvh flex-col">
              {supportBanner}
              <div className="panel-support-frame min-h-0 flex-1 overflow-y-auto">{shell}</div>
            </div>
          ) : (
            shell
          )}
          <Toaster position="bottom-right" />
          <PendingUnloadGuard />
        </ConfirmProvider>
      </TooltipProvider>
    </PanelThemeProvider>
  );
}
