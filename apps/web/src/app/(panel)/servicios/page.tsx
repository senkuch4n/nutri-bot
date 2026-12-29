import { Tag } from "lucide-react";
import {
  MERCADOPAGO_TEXT as MP,
  formatPrice,
  parseServiceReminders,
  serviceBotSteps,
  shouldWarnDepositWithoutMercadoPago,
} from "@nutri-bot/core";
import { getMercadoPagoConnectionView, getTenantProfessional } from "@nutri-bot/db/domain";
import { Alert, ButtonLink, EmptyState } from "@/components/ui";
import { BrandSurface } from "@/components/brand-surface";
import { listServices } from "@/lib/services";
import { requirePageContext } from "@/lib/tenant-context";
import { NewServiceButton } from "./new-service-button";
import { ServicesView, type ServiceView } from "./services-view";

export const dynamic = "force-dynamic";

export default async function ServiciosPage() {
  const ctx = await requirePageContext();
  const [pro, services, mp] = await Promise.all([
    getTenantProfessional(ctx.tenantId),
    listServices(ctx),
    getMercadoPagoConnectionView(ctx),
  ]);
  // HU-023: sin cuenta de Mercado Pago "conectada", los servicios con seña no se pueden reservar por WhatsApp.
  const mercadoPagoReady = mp.status === "connected";

  const now = new Date();
  // Solo datos planos al cliente (T9a): textos ya armados, nada de funciones ni componentes.
  const views: ServiceView[] = services.map((s) => {
    const reminders = parseServiceReminders(s.reminders);
    const depositValue = s.depositValue?.toString() ?? null;
    return {
      priceLabel: formatPrice(s.price.toString(), pro.currency),
      steps: serviceBotSteps(
        {
          name: s.name,
          price: Number(s.price.toString()),
          requiresDeposit: s.requiresDeposit,
          depositKind: s.depositKind,
          depositValue: depositValue === null ? null : Number(depositValue),
          prepInstructions: s.prepInstructions,
          prepLeadHours: s.prepLeadHours,
          asksReason: s.asksReason,
          reminders,
        },
        { currency: pro.currency, tz: pro.timezone, now },
      ),
      service: {
        id: s.id,
        name: s.name,
        description: s.description,
        price: s.price.toString(),
        durationMin: s.durationMin,
        color: s.color,
        active: s.active,
        requiresDeposit: s.requiresDeposit,
        depositKind: s.depositKind,
        depositValue,
        prepInstructions: s.prepInstructions,
        prepLeadHours: s.prepLeadHours,
        asksReason: s.asksReason,
        reminders,
      },
    };
  });

  return (
    // Acento en negro, como la ficha y el resumen (globals.css, .ink-accent).
    // Desde lg la pantalla mide lo que el workspace (sidebar-layout.css: su margen y el py-8 de <main>): scrollea la
    // lista y el detalle queda siempre a la vista.
    <div className="ink-accent lg:flex lg:h-[calc(100dvh-5.25rem)] lg:min-h-[46rem] lg:flex-col xl:min-h-[38rem]">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-title-1 font-medium">Servicios</h1>
          <p className="mt-1 text-subheadline text-muted-foreground">Lo que el bot les ofrece a tus pacientes.</p>
        </div>
        <NewServiceButton currency={pro.currency} mercadoPagoReady={mercadoPagoReady} />
      </header>

      {shouldWarnDepositWithoutMercadoPago(mp) ? (
        <Alert tone="warning" title={MP.depositWarningTitle} className="mb-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>{MP.depositWarningBody}</p>
            <ButtonLink href="/ajustes?tab=mercadopago" variant="secondary">
              {MP.depositWarningAction}
            </ButtonLink>
          </div>
        </Alert>
      ) : null}

      {views.length === 0 ? (
        <BrandSurface className="home-enter rounded-[1.75rem]">
          <EmptyState
            icon={Tag}
            title="Todavía no hay servicios"
            description="Cargá el primero para que el bot pueda ofrecerlo."
            action={
              <NewServiceButton
                currency={pro.currency}
                mercadoPagoReady={mercadoPagoReady}
                label="Crear el primer servicio"
                variant="tinted"
              />
            }
          />
        </BrandSurface>
      ) : (
        <ServicesView services={views} currency={pro.currency} mercadoPagoReady={mercadoPagoReady} />
      )}
    </div>
  );
}
