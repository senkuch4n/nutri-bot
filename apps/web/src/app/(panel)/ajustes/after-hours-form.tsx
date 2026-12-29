"use client";

import { useId } from "react";
import { SETTINGS_TEXT as T } from "@nutri-bot/core";
import { Switch } from "@/components/primitives/switch";
import { Input, cn } from "@/components/ui";
import { saveAfterHoursAction } from "./actions";
import { SettingsTopic } from "./settings-topic";
import { SaveBar, settingsFieldClass, useSettingsForm } from "./settings-ui";

/**
 * HU-011 (D1): horario de atención de la opción 0. Fuera de él, el bot toma la consulta y la resume al
 * terminar la franja. HU-017b-4: "Atendés consultas de X a Y" (X = `attendFrom` = fin de la franja fuera
 * de horario, Y = `attendTo` = inicio). Mismos campos y misma action.
 */
export function AfterHoursForm({
  defaults,
}: {
  defaults: { enabled: boolean; attendFrom: string; attendTo: string };
}) {
  const form = useSettingsForm(
    "whatsapp",
    { afterHoursEnabled: defaults.enabled ? "1" : "0", attendFrom: defaults.attendFrom, attendTo: defaults.attendTo },
    saveAfterHoursAction,
  );
  const { values, set } = form;
  const enabled = values.afterHoursEnabled === "1";
  const fromId = useId();
  const toId = useId();

  return (
    <form onSubmit={form.onSubmit}>
      <SettingsTopic
        title={T.afterHoursToggle}
        description={enabled ? T.afterHoursOn(values.attendFrom || "—") : T.afterHoursOff}
        descriptionId="after-hours-desc"
        control={
          <Switch
            id="after-hours-activo"
            aria-label={T.afterHoursToggle}
            aria-describedby="after-hours-desc"
            checked={enabled}
            onCheckedChange={(checked) => set("afterHoursEnabled", checked ? "1" : "0")}
          />
        }
      >
        {/* Los horarios siguen editables con el switch apagado, así no se pierden. */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <label htmlFor={fromId} className="text-callout text-muted-foreground">
            {T.attendFrom}
          </label>
          <Input
            id={fromId}
            type="time"
            name="attendFrom"
            required
            autoComplete="off"
            className={cn(settingsFieldClass, "w-40")}
            value={values.attendFrom}
            onChange={(e) => set("attendFrom", e.currentTarget.value)}
          />
          <label htmlFor={toId} className="text-callout text-muted-foreground">
            {T.attendTo}
          </label>
          <Input
            id={toId}
            type="time"
            name="attendTo"
            required
            autoComplete="off"
            className={cn(settingsFieldClass, "w-40")}
            value={values.attendTo}
            onChange={(e) => set("attendTo", e.currentTarget.value)}
          />
        </div>
      </SettingsTopic>
      <input type="hidden" name="afterHoursEnabled" value={values.afterHoursEnabled} />
      <SaveBar dirty={form.dirty} pending={form.pending} error={form.error} />
    </form>
  );
}
