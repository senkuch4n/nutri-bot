"use client";

import { updateTemplateAction } from "@/app/(panel)/plantillas/actions";
import { useDraft } from "./use-draft";

/** La misma regla que la action (plantillas/actions.ts). */
export const titleError = (title: string): string | null => (title.trim().length < 2 ? "El nombre necesita al menos dos letras." : null);

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text);

/** El nombre y las notas del menú, que van juntos en la misma action: una nota se guarda aunque el nombre todavía no se pueda. */
export function useMenuHeading({ id, title, notes }: { id: string; title: string; notes: string | null }) {
  const field = useDraft(`${id}/nombre-y-notas`, { title, notes: notes ?? "" }, {
    problems(value) {
      const problem = titleError(value.title);
      return problem ? { title: problem } : {};
    },
    send(value) {
      const form = new FormData();
      form.set("title", value.title);
      form.set("notes", value.notes);
      return updateTemplateAction(id, { ok: false }, form);
    },
    lost(value, fields, saved) {
      const what = [
        fields.includes("title") ? `el nombre «${short(value.title)}»` : null,
        fields.includes("notes") ? (value.notes ? `las notas «${short(value.notes)}»` : "que borraste las notas") : null,
      ].filter(Boolean).join(" ni ");
      return `No se guardó ${what} en «${saved.title}».`;
    },
  });
  return { title: field("title", { blank: true }), notes: field("notes", { blank: true }) };
}
