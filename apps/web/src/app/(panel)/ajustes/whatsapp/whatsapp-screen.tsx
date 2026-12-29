import { CircleCheck, CircleSlash } from "lucide-react";
import { prisma } from "@nutri-bot/db";
import { SETTINGS_TEXT as T, formatInTimeZone } from "@nutri-bot/core";
import { AutoRefresh } from "@/components/auto-refresh";
import { Alert, Button, ButtonLink, PageHeader } from "@/components/ui";
import { getTenantProfessional } from "@/lib/professional";
import { requirePageContext } from "@/lib/tenant-context";
import { connectWhatsAppAction, disconnectWhatsAppAction } from "./actions";

export default async function WhatsAppStatusScreen() {
  const ctx = await requirePageContext();
  const canLink = ctx.access.kind === "member" && ctx.access.role === "OWNER";
  const [pro, status] = await Promise.all([
    getTenantProfessional(ctx.tenantId),
    prisma.botStatus.findUnique({
      where: { tenantId: ctx.tenantId },
      select: { sessionKey: true, connected: true, qr: canLink, lastConnectedAt: true },
    }),
  ]);

  // Status and intent come from the same row snapshot. The bot may publish only for its current key.
  const active = status?.sessionKey != null;
  const connected = active && status.connected;
  const qr = canLink && active && !connected ? status.qr : null;
  const StatusIcon = connected ? CircleCheck : CircleSlash;

  return (
    <div className="mx-auto max-w-2xl">
      {active ? <AutoRefresh seconds={5} /> : null}

      <PageHeader title={T.linkTitle} description={T.linkDescription} back={{ href: "/ajustes?tab=whatsapp", label: T.back }} />

      <div className="space-y-6">
        <div className="flex items-center gap-3 border-t border-border pt-5">
          <StatusIcon
            className={connected ? "size-8 shrink-0 text-success" : "size-8 shrink-0 text-destructive"}
            strokeWidth={1.75}
            aria-hidden
          />
          <div className="min-w-0">
            <p className="text-title-3">{connected ? T.connected : T.disconnected}</p>
            {status?.lastConnectedAt ? (
              <p className="text-callout tabular-nums text-muted-foreground">
                {T.lastConnected(formatInTimeZone(status.lastConnectedAt, pro.timezone, "dd/MM/yyyy · HH:mm"))}
              </p>
            ) : null}
          </div>
        </div>

        {canLink ? (
          <form action={active ? disconnectWhatsAppAction : connectWhatsAppAction}>
            <Button type="submit" className="rounded-full px-5" variant={active ? "secondary" : "primary"}>
              {active ? "Desvincular WhatsApp" : "Vincular WhatsApp"}
            </Button>
          </form>
        ) : null}

        {connected ? (
          <div className="space-y-4">
            <p className="text-body">{T.linkDone}</p>
            <ButtonLink href="/ajustes?tab=whatsapp" variant="secondary" className="rounded-full">
              {T.backToSettings}
            </ButtonLink>
          </div>
        ) : null}

        {qr ? (
          <div className="flex flex-col gap-6 border-t border-border pt-6 md:flex-row md:items-start">
            <ol className="flex-1 space-y-4">
              {T.linkSteps.map((step, i) => (
                <li key={step} className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-callout font-semibold tabular-nums text-primary-foreground"
                  >
                    {i + 1}
                  </span>
                  <span className="pt-0.5 text-body">
                    <span className="sr-only">Paso {i + 1}: </span>
                    {i === 1 ? (
                      <>
                        Tocá <strong className="font-semibold">Dispositivos vinculados</strong> →{" "}
                        <strong className="font-semibold">Vincular un dispositivo</strong>
                      </>
                    ) : (
                      step
                    )}
                  </span>
                </li>
              ))}
            </ol>
            <div className="flex flex-col items-center gap-2">
              {qr.startsWith("data:image") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={qr}
                  alt={T.linkQrAlt}
                  width={280}
                  height={280}
                  className="size-[17.5rem] rounded-lg border bg-white p-2"
                />
              ) : (
                <pre
                  aria-label={T.linkQrAlt}
                  className="min-w-[16.5rem] overflow-x-auto rounded-lg bg-white p-3 text-xs leading-none text-black"
                >
                  {qr}
                </pre>
              )}
              <p className="text-footnote text-muted-foreground">{T.linkAutoRefresh}</p>
            </div>
          </div>
        ) : null}

        {canLink && active && !connected && !qr ? (
          <Alert tone="warning">
            <p>Esperando el código QR para vincular WhatsApp. Esta pantalla se actualiza sola.</p>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}
