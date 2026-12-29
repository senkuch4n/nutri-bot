import { OUTBOX_TEXT } from "@nutri-bot/core";
import { ButtonLink } from "@/components/ui";

/** Con WhatsApp desconectado nada sale: cuántos mensajes esperan y el camino para conectarlo. */
export function ConnectionNotice({ pending }: { pending: number }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[1.5rem] bg-muted py-3 pl-6 pr-3 text-callout">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
      <p className="min-w-0 flex-1 basis-60">
        {OUTBOX_TEXT.disconnected} <span className="text-muted-foreground">{OUTBOX_TEXT.waiting(pending)}</span>
      </p>
      <ButtonLink href="/ajustes/whatsapp" variant="secondary" className="h-11 rounded-full bg-background px-5 shadow-card max-sm:mr-3 max-sm:w-full">
        {OUTBOX_TEXT.connect}
      </ButtonLink>
    </div>
  );
}
