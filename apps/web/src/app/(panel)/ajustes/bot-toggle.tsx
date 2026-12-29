"use client";

import { useOptimistic, useTransition } from "react";
import { Switch } from "@/components/primitives/switch";
import { cn } from "@/components/ui";
import { notify } from "@/lib/notify";
import { setBotPausedAction } from "./actions";
import { SettingsTopic } from "./settings-topic";

/** "Bot activo". Aplica al instante, como siempre (D19). */
export function BotToggle({ paused }: { paused: boolean }) {
  const [pending, start] = useTransition();
  const [shownPaused, setShownPaused] = useOptimistic(paused);

  return (
    <SettingsTopic
      title="Bot activo"
      descriptionId="bot-activo-desc"
      description={
        <span className={cn(shownPaused && "font-medium text-warning")}>
          {shownPaused
            ? "El bot no está respondiendo ningún mensaje."
            : "Responde solo cuando escriben turno, menú u otra palabra clave."}
        </span>
      }
      control={
        <Switch
          id="bot-activo"
          aria-label="Bot activo"
          checked={!shownPaused}
          disabled={pending}
          aria-busy={pending || undefined}
          aria-describedby="bot-activo-desc"
          // `!checked` es `!paused` al tocarlo: misma llamada que antes.
          onCheckedChange={(checked) =>
            start(async () => {
              setShownPaused(!checked);
              try {
                await setBotPausedAction(!checked);
              } catch {
                notify.error();
              }
            })
          }
        />
      }
    />
  );
}
