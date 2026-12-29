"use client";

import { useId } from "react";
import { SETTINGS_TEXT as T } from "@nutri-bot/core";
import { SettingsTopic } from "./settings-topic";
import { Input } from "@/components/ui";
import { saveSignatureIdentityAction } from "./actions";
import { SaveBar, settingsFieldClass, useSettingsForm } from "./settings-ui";

export type SignatureIdentityDefaults = { title: string; licenseNumber: string };

/** HU-007 (D1), HU-016: título y matrícula del informe y del portal. Guarda solo estas dos columnas (Q19). */
export function SignatureIdentityForm({
  defaults,
  description,
}: {
  defaults: SignatureIdentityDefaults;
  description: string;
}) {
  const form = useSettingsForm("pdf", defaults, saveSignatureIdentityAction);
  const { values, set } = form;
  const titleId = useId();
  const licenseId = useId();

  return (
    <form onSubmit={form.onSubmit} noValidate>
      <SettingsTopic
        wide
        title={T.titleLabel}
        htmlFor={titleId}
        description={T.titleHelp}
        control={
          <Input
            id={titleId}
            className={settingsFieldClass}
            name="title"
            maxLength={20}
            placeholder="Lic."
            autoComplete="honorific-prefix"
            value={values.title}
            onChange={(e) => set("title", e.currentTarget.value)}
          />
        }
      />
      <SettingsTopic
        wide
        title={T.licenseLabel}
        htmlFor={licenseId}
        description={description}
        control={
          <Input
            id={licenseId}
            className={settingsFieldClass}
            name="licenseNumber"
            maxLength={40}
            placeholder="M.P. 852"
            autoComplete="off"
            spellCheck={false}
            value={values.licenseNumber}
            onChange={(e) => set("licenseNumber", e.currentTarget.value)}
          />
        }
      />
      <SaveBar dirty={form.dirty} pending={form.pending} error={form.error} />
    </form>
  );
}
