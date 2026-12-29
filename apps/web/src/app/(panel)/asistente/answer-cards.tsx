import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AccountAvatar } from "@/components/shell/account-avatar";
import { BrandSurface } from "@/components/brand-surface";
import { cn } from "@/components/ui";
import type { AssistantCard } from "@/lib/assistant-cards";

const PANEL = "rounded-[1.75rem] border border-black/[0.05] bg-[#fcfbfd] more-contrast:border-input";
const FOCUS = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const appointments = (n: number) => `${n} ${n === 1 ? "turno" : "turnos"}`;

/** Lo que el asistente consultó, como tarjetas; cada una lleva a su pantalla. */
export function AnswerCard({ card, className, style }: { card: AssistantCard; className?: string; style?: CSSProperties }) {
  if (card.kind === "billing") {
    return (
      <BrandSurface className={cn("rounded-[1.75rem] p-6", className)} style={style}>
        <p className="text-callout text-foreground/75">Cobrado</p>
        <p className="mt-1 break-words text-[2.75rem] font-medium leading-tight tracking-tight tabular-nums">{card.total}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 text-callout text-foreground/75">
          <p className="tabular-nums">
            {card.payments} {card.payments === 1 ? "pago" : "pagos"} · {card.range}
          </p>
          <CardLink href="/pagos">Ver pagos</CardLink>
        </div>
      </BrandSurface>
    );
  }
  if (card.kind === "patient") {
    return (
      <section aria-label={card.name} className={cn(PANEL, "p-6", className)} style={style}>
        <div className="flex items-center gap-4">
          <AccountAvatar seed={card.id} className="size-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-title-3 font-medium">{card.name}</p>
            {card.archived ? <p className="text-footnote text-muted-foreground">Archivada</p> : null}
          </div>
          <CardLink href={`/pacientes/${card.id}`}>Ver ficha</CardLink>
        </div>
        {card.facts.length > 0 ? (
          <dl className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {card.facts.map((f) => (
              <div key={f.label} className="min-w-0">
                <dt className="text-footnote text-muted-foreground">{f.label}</dt>
                <dd className="mt-0.5 break-words text-callout font-medium">{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </section>
    );
  }
  const shown = card.days.reduce((n, d) => n + d.items.length, 0);
  return (
    <section aria-label={appointments(card.total)} className={cn(PANEL, "px-6 pb-3 pt-5", className)} style={style}>
      <div className="flex items-center justify-between gap-4">
        <p className="text-title-3 font-medium tabular-nums">{appointments(card.total)}</p>
        <CardLink href="/turnos">Ver turnos</CardLink>
      </div>
      {card.days.map((d, i) => (
        <div key={`${d.day}-${i}`} className="mt-2">
          <p className="text-footnote text-muted-foreground first-letter:uppercase">{d.day}</p>
          <ul className="divide-y divide-black/[0.06]">
            {d.items.map((a, j) => (
              <li key={j} className="flex min-h-14 items-center gap-4 py-2">
                <span className="w-12 shrink-0 text-callout font-medium tabular-nums text-[var(--brand)]">{a.time}</span>
                <span aria-hidden className="h-8 w-1 shrink-0 rounded-full bg-[var(--brand)] opacity-30" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-callout font-medium">{a.patient}</span>
                  <span className="block truncate text-footnote text-muted-foreground">{a.service}</span>
                </span>
                {a.awaiting ? <span className="shrink-0 text-footnote text-muted-foreground">Falta la seña</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {card.total > shown ? <p className="pb-2 text-footnote text-muted-foreground">y {card.total - shown} más</p> : null}
    </section>
  );
}

function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={cn("inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full text-callout font-medium text-[var(--brand)] pressed:opacity-60", FOCUS)}
    >
      {children}
      <ArrowUpRight className="size-4" strokeWidth={1.75} aria-hidden />
    </Link>
  );
}
