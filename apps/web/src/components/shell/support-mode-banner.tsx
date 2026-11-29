import { Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { SUPPORT_TEXT, type SupportMode } from "@nutri-bot/core";
import { SupportDeniedNotice } from "./support-denied-notice";

/**
 * 025d (9.3): franja fija del modo soporte. Arriba de todo el panel, no se puede cerrar, ícono + texto (el
 * estado no depende solo del color). Dice de quién es el consultorio, que todo queda registrado, el modo y
 * cuándo vence (en la zona de la profesional). Debajo, el aviso de un rechazo (?soporte=…), si lo hay.
 */
export function SupportModeBanner({ name, until, mode }: { name: string | null; until: string; mode: SupportMode }) {
  const title = name ? SUPPORT_TEXT.bannerTitle(name) : SUPPORT_TEXT.bannerTitleNoName;
  const detail = mode === "READ_WRITE" ? SUPPORT_TEXT.bannerReadWrite(until) : SUPPORT_TEXT.bannerReadOnly(until);
  return (
    <div className="sticky top-0 z-40 shrink-0">
      <div
        role="status"
        className="flex min-h-10 w-full items-start gap-2.5 bg-warning-muted px-4 py-2 text-callout text-warning more-contrast:border-b more-contrast:border-warning sm:items-center lg:px-6"
      >
        <ShieldAlert className="mt-0.5 size-4 shrink-0 sm:mt-0" strokeWidth={2} aria-hidden />
        <p className="min-w-0 flex-1 text-pretty">
          <span className="text-foreground">{title}</span>{" "}
          <span className="whitespace-nowrap font-semibold">{detail}</span>
        </p>
      </div>
      <Suspense fallback={null}>
        <SupportDeniedNotice />
      </Suspense>
    </div>
  );
}
