import { CircleCheck, CircleSlash, MessageCircle, MessageCircleOff, Wallet } from "lucide-react";
import {
  GOOGLE_CALENDAR_TEXT as G,
  MERCADOPAGO_TEXT as MP,
  PROFESSIONAL_TEXT,
  SETTINGS_TEXT as T,
  SUBSCRIPTION_TEXT,
  SUPPORT_TEXT,
  TEAM_TEXT,
  formatInTimeZone,
  formatSupportUntil,
  formatPhone,
  professionalLogoNotice,
  professionalSignatureLines,
  shouldWarnDepositWithoutMercadoPago,
  type MercadoPagoConnectionStatus,
} from "@nutri-bot/core";
import { prisma } from "@nutri-bot/db";
import {
  getMercadoPagoConnectionView,
  getTenantSubscriptionView,
  listActiveSupportGrants,
  listTenantMembers,
  type TenantSubscriptionView,
} from "@nutri-bot/db/domain";
import { getGoogleCalendarConnectionView } from "@nutri-bot/db/domain/googleCalendar";
import { GroupedListRow } from "@/components/grouped-list";
import { Alert, ButtonLink } from "@/components/ui";
import { getBotAiKeyStatus } from "@/lib/bot-ai";
import { getTenantProfessional } from "@/lib/professional";
import { tenantProfessionalWhere } from "@/lib/tenant-professional";
import { requirePageContext } from "@/lib/tenant-context";
import { DetailDisclosure } from "../pacientes/[id]/detail-disclosure";
import { AfterHoursForm } from "./after-hours-form";
import { AppearanceSection } from "./appearance-section";
import { AjustesTabs, type AjustesTabValue } from "./ajustes-tabs";
import { BotAiForm } from "./bot-ai-form";
import { BotToggle } from "./bot-toggle";
import { GeneralForm } from "./general-form";
import {
  GoogleCalendarCallbackBanner,
  GoogleCalendarConnectButton,
  GoogleCalendarForm,
  GoogleDisconnectButton,
} from "./google-calendar-form";
import { LogoForm } from "./logo-form";
import {
  MercadoPagoCallbackBanner,
  MercadoPagoConnectButton,
  MercadoPagoDisconnectButton,
} from "./mercadopago-section";
import { PdfStyleForm } from "./pdf-style-form";
import { SETTINGS_PILL, SETTINGS_PILL_SOFT, SettingsTopic, SettingsList, SettingsNotice } from "./settings-topic";
import { SignatureForm } from "./signature-form";
import { SignatureIdentityForm } from "./signature-identity-form";
import { TeamSection } from "./team-section";

/** Ícono + texto: el estado no depende solo del color. */
function StatusValue({ ok, children }: { ok: boolean; children: string }) {
  const Icon = ok ? CircleCheck : CircleSlash;
  return (
    <span className={ok ? "inline-flex items-center gap-1.5 text-success" : "inline-flex items-center gap-1.5 text-destructive"}>
      <Icon className="size-4" strokeWidth={2} aria-hidden />
      {children}
    </span>
  );
}

/** HU-023: estado de la cuenta de Mercado Pago, con ícono + texto. "No conectada" en tono neutro salvo
 *  que haya servicios con seña (ahí es una alerta). */
function mercadoPagoStatusLabel(status: MercadoPagoConnectionStatus): string {
  switch (status) {
    case "connected":
      return MP.connected;
    case "needs_reconnect":
      return MP.needsReconnect;
    case "not_configured":
      return MP.notConfigured;
    default:
      return MP.notConnected;
  }
}

/** "12 de noviembre de 2026" en la zona de la profesional. */
function formatConnectedAt(date: Date, tz: string): string {
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "long", timeZone: tz }).format(date);
}

/** HU-029b (§B.6.3): estado corto de la suscripción. Un checkout abandonado (nunca autorizado) no es una baja. */
function subscriptionSummary(view: TenantSubscriptionView): string {
  if (view.availability !== "enabled") return SUBSCRIPTION_TEXT.unavailableShort;
  const sub = view.subscription;
  if (!sub || (sub.status === "CANCELED" && !sub.authorized)) return SUBSCRIPTION_TEXT.summaryNone;
  return SUBSCRIPTION_TEXT.summary[sub.status];
}

export default async function SettingsScreen() {
  const ctx = await requirePageContext();
  // HU-025 (7.2.1, D4): Equipo solo para la responsable; soporte (025d) nunca.
  const isOwner = ctx.access.kind === "member" && ctx.access.role === "OWNER";
  // 025d (C2): en modo soporte la firma no se muestra (ni se puede cambiar).
  const isSupport = ctx.access.kind === "support";
  const [pro, botStatus, logo, mp, gc, members, subscriptionView, supportGrants] = await Promise.all([
    getTenantProfessional(ctx.tenantId),
    // HU-025: el estado de WhatsApp y el logo son los del consultorio de la sesión.
    prisma.botStatus.findUnique({ where: { tenantId: ctx.tenantId } }),
    prisma.professional.findUnique({ where: tenantProfessionalWhere(ctx), select: { logoData: true } }),
    getMercadoPagoConnectionView(ctx),
    // HU-028b: la conexión de Google Calendar del consultorio (sin tokens).
    getGoogleCalendarConnectionView(ctx),
    isOwner ? listTenantMembers(ctx.tenantId) : Promise.resolve(null),
    // HU-029b: la suscripción del consultorio (sin ids ni URLs de MP).
    getTenantSubscriptionView({ tenantId: ctx.tenantId }, { userId: ctx.userId }),
    // 025d (C4): la responsable ve los permisos de soporte vigentes (solo modo y vencimiento).
    isOwner ? listActiveSupportGrants(ctx.tenantId, new Date()) : Promise.resolve([]),
  ]);
  const subscriptionText = subscriptionSummary(subscriptionView);
  const googleConnected = gc.status === "connected";
  const botConnected = botStatus?.connected ?? false;
  const calendarId = gc.calendarId ?? "";
  const usesMainCalendar = calendarId === "" || calendarId === "primary";
  const phoneDigits = pro.phoneJid?.split("@")[0] ?? "";

  const banner = botConnected ? null : (
    <SettingsNotice
      tone="danger"
      icon={MessageCircleOff}
      title={T.botDisconnected}
      action={
        <ButtonLink href="/ajustes/whatsapp" className="rounded-full">
          {T.connectWhatsapp}
        </ButtonLink>
      }
    >
      {T.botDisconnectedHelp}
    </SettingsNotice>
  );

  const general = (
    <GeneralForm
      defaults={{
        timezone: pro.timezone,
        currency: pro.currency,
        phone: phoneDigits ? formatPhone(phoneDigits) : "",
        acceptedInsurances: pro.acceptedInsurances ?? "",
      }}
    />
  );

  const whatsapp = (
    <>
      <SettingsTopic
        icon={botConnected ? MessageCircle : MessageCircleOff}
        tone={botConnected ? "brand" : "danger"}
        cloud={botConnected}
        title={botConnected ? T.botConnected : T.botDisconnected}
        description={botConnected ? T.botConnectedHelp : T.botDisconnectedHelp}
        control={
          <ButtonLink
            href="/ajustes/whatsapp"
            variant={botConnected ? "secondary" : "primary"}
            className={botConnected ? SETTINGS_PILL_SOFT : SETTINGS_PILL}
          >
            {botConnected ? T.viewConnection : T.connectWhatsapp}
          </ButtonLink>
        }
      />
      <BotToggle paused={pro.botPaused} />
      <AfterHoursForm
        defaults={{
          enabled: pro.afterHoursEnabled,
          attendFrom: pro.afterHoursEnd,
          attendTo: pro.afterHoursStart,
        }}
      />
      <BotAiForm defaults={{ enabled: pro.botAiEnabled, info: pro.botAiInfo ?? "" }} keyStatus={getBotAiKeyStatus()} />
    </>
  );

  const google = (
    <>
      <div className="space-y-3 pb-4 empty:hidden">
        <GoogleCalendarCallbackBanner />
        {gc.syncError ? (
          <Alert tone="danger">
            <p>{T.googleSyncError}</p>
            <DetailDisclosure label={T.technicalDetail}>
              <p className="break-words text-footnote text-muted-foreground" translate="no">
                {gc.syncError}
              </p>
            </DetailDisclosure>
          </Alert>
        ) : null}
        {gc.status === "not_configured" ? (
          <Alert tone="warning">
            <p>{G.callback.not_configured}</p>
          </Alert>
        ) : null}
      </div>
      <SettingsTopic title={T.googleTitle} description={T.googleHelp} cloud={googleConnected && !gc.syncError}>
        <SettingsList>
          <GroupedListRow
            label="Estado"
            value={
              <StatusValue ok={googleConnected}>{googleConnected ? T.googleConnected : T.googleNotConnected}</StatusValue>
            }
          />
          {googleConnected && gc.googleEmail ? (
            <GroupedListRow
              label={G.account}
              value={
                <span className="block max-w-[11rem] break-all text-right sm:max-w-xs" translate="no">
                  {gc.googleEmail}
                </span>
              }
            />
          ) : null}
          {googleConnected ? (
            <GroupedListRow
              label={T.googleCalendar}
              value={usesMainCalendar ? T.googleMainCalendar : T.googleOtherCalendar}
            />
          ) : null}
        </SettingsList>
        {/* HU-028b (D4b): solo el OWNER conecta, reconecta, desconecta y elige el calendario. */}
        {isOwner ? (
          <div className="flex flex-wrap items-center gap-3">
            {googleConnected ? (
              <>
                <GoogleCalendarConnectButton reconnect variant="secondary" />
                <GoogleDisconnectButton />
              </>
            ) : (
              <GoogleCalendarConnectButton disabled={gc.status === "not_configured"} />
            )}
          </div>
        ) : null}
        {googleConnected && isOwner ? (
          <DetailDisclosure label={T.googleAdvanced}>
            <GoogleCalendarForm defaultId={calendarId} />
          </DetailDisclosure>
        ) : null}
      </SettingsTopic>
    </>
  );

  // HU-023: Ajustes → Mercado Pago (4 estados: no configurada, sin cuenta, conectada, hay que reconectar).
  const mpHasAccount = mp.status === "connected" || mp.status === "needs_reconnect";
  const mpStatusValue =
    mp.status === "connected" ? (
      <StatusValue ok>{MP.connected}</StatusValue>
    ) : mp.status === "needs_reconnect" || (mp.status === "not_connected" && mp.hasActiveDepositServices) ? (
      <StatusValue ok={false}>{mercadoPagoStatusLabel(mp.status)}</StatusValue>
    ) : (
      <span className="text-muted-foreground">{mercadoPagoStatusLabel(mp.status)}</span>
    );
  const mercadopago = (
    <>
      <div className="space-y-3 pb-4 empty:hidden">
        <MercadoPagoCallbackBanner />
        {mp.status === "needs_reconnect" && mp.errorCode ? (
          <Alert tone="danger">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>{MP.errorAlert(MP.errorReasons[mp.errorCode])}</p>
              {/* HU-028a (D4b): solo el OWNER conecta, reconecta o desconecta. */}
              {isOwner ? <MercadoPagoConnectButton reconnect /> : null}
            </div>
          </Alert>
        ) : null}
        {mp.status === "not_configured" ? (
          <Alert tone="warning">
            <p>{MP.callback.not_configured}</p>
          </Alert>
        ) : null}
      </div>
      <SettingsTopic
        title="Tu cuenta de Mercado Pago"
        description={mpHasAccount ? undefined : MP.help}
        cloud={mp.status === "connected"}
      >
        <SettingsList>
          <GroupedListRow
            label="Estado"
            value={mpStatusValue}
            description={mpHasAccount && mp.liveMode === false ? MP.testAccount : undefined}
          />
          {mpHasAccount && (mp.nickname || mp.email) ? (
            <GroupedListRow
              label={MP.user}
              value={
                <span className="flex max-w-[11rem] flex-col items-end text-right sm:max-w-xs">
                  <span className="break-all" translate="no">{mp.nickname ?? mp.email}</span>
                  {mp.nickname && mp.email ? (
                    <span className="break-all text-footnote text-muted-foreground" translate="no">{mp.email}</span>
                  ) : null}
                </span>
              }
            />
          ) : null}
          {mpHasAccount && mp.userId ? (
            <GroupedListRow label={MP.userId} value={<span translate="no" className="tabular-nums">{mp.userId}</span>} />
          ) : null}
          {mpHasAccount && mp.connectedAt ? (
            <GroupedListRow label={MP.connectedAt} value={formatConnectedAt(mp.connectedAt, pro.timezone)} />
          ) : null}
        </SettingsList>
        {isOwner ? (
          <div className="flex flex-wrap items-center gap-3">
            {mp.status === "connected" ? (
              <>
                <MercadoPagoConnectButton reconnect variant="secondary" />
                <MercadoPagoDisconnectButton pendingDepositCount={mp.pendingDepositCount} />
              </>
            ) : mp.status === "needs_reconnect" ? (
              <MercadoPagoDisconnectButton pendingDepositCount={mp.pendingDepositCount} />
            ) : (
              <MercadoPagoConnectButton disabled={mp.status === "not_configured"} />
            )}
          </div>
        ) : null}
      </SettingsTopic>
    </>
  );

  const mercadoPagoBanner = shouldWarnDepositWithoutMercadoPago(mp) ? (
    <SettingsNotice
      tone="warning"
      icon={Wallet}
      title={MP.depositWarningTitle}
      action={
        // `replace`: es otra sección de este mismo modal, no un paso más para volver.
        <ButtonLink href="/ajustes?tab=mercadopago" replace scroll={false} variant="secondary" className={SETTINGS_PILL_SOFT}>
          {MP.depositWarningAction}
        </ButtonLink>
      }
    >
      {MP.depositWarningBody}
    </SettingsNotice>
  ) : null;

  const pdf = (
    <>
      <SignatureIdentityForm
        defaults={{ title: pro.title ?? "", licenseNumber: pro.licenseNumber ?? "" }}
        description={PROFESSIONAL_TEXT.cardDescription}
      />
      <SettingsTopic title="Firma">
        <SignatureForm
          hasSignature={pro.signatureMimeType !== null}
          version={pro.updatedAt.getTime()}
          lines={professionalSignatureLines({ title: pro.title, name: pro.name, licenseNumber: pro.licenseNumber })}
          hiddenInSupport={isSupport}
        />
      </SettingsTopic>
      <SettingsTopic title={T.logoTitle} description={PROFESSIONAL_TEXT.logoDescription}>
        <LogoForm
          hasLogo={Boolean(logo?.logoData)}
          version={pro.updatedAt.getTime()}
          unsupportedNotice={logo?.logoData ? professionalLogoNotice(pro.logoMimeType) : null}
        />
      </SettingsTopic>
      <PdfStyleForm defaults={{ pdfAccentColor: pro.pdfAccentColor ?? "", pdfFooterText: pro.pdfFooterText ?? "" }} />
    </>
  );

  const equipo = members ? (
    <TeamSection
      members={members.map((m) => ({
        userId: m.userId,
        email: m.email,
        role: m.role,
        sinceLabel: formatInTimeZone(m.createdAt, pro.timezone, "dd/MM/yyyy"),
        isSelf: m.userId === ctx.userId,
      }))}
      supportGrants={supportGrants.map((g) => {
        const until = formatSupportUntil(g.expiresAt, pro.timezone);
        return { label: g.mode === "READ_WRITE" ? SUPPORT_TEXT.teamRowReadWrite(until) : SUPPORT_TEXT.teamRowReadOnly(until) };
      })}
    />
  ) : undefined;
  // HU-029b (§B.6.3): visible para todos los miembros; la gestión vive en /ajustes/suscripcion.
  const suscripcion = (
    <SettingsTopic
      title={`Tu ${SUBSCRIPTION_TEXT.tabLabel.toLowerCase()}`}
      description={subscriptionText}
      control={
        <ButtonLink href="/ajustes/suscripcion" variant="secondary" className={SETTINGS_PILL_SOFT}>
          {SUBSCRIPTION_TEXT.openScreen}
        </ButtonLink>
      }
    />
  );
  // Lista literal: AJUSTES_TABS vive en un módulo "use client" y no se puede leer desde el servidor.
  const tabs: AjustesTabValue[] = ["general", "whatsapp", "google", "mercadopago", "suscripcion", "apariencia", "pdf", ...(equipo ? (["equipo"] as const) : [])];

  return (
    <AjustesTabs
      tabs={tabs}
      panels={{ general, whatsapp, google, mercadopago, apariencia: <AppearanceSection />, suscripcion, pdf, ...(equipo ? { equipo } : {}) }}
      summaries={{
        whatsapp: botConnected ? T.connected : T.disconnected,
        google: googleConnected ? T.googleConnected : T.googleNotConnected,
        mercadopago: mercadoPagoStatusLabel(mp.status),
        suscripcion: subscriptionText,
        ...(members ? { equipo: TEAM_TEXT.summary(members.length) } : {}),
      }}
      banner={banner}
      mercadoPagoBanner={mercadoPagoBanner}
    />
  );
}
