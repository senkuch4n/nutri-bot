"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMenus } from "@/app/(panel)/plantillas/menus-context";
import type { DraftRules } from "@/app/(panel)/plantillas/save-tracker";

/**
 * Textos que se escriben en su lugar (InlineText) y se guardan solos: al terminar, en una pausa y al irse. Quien los cuida es
 * plantillas/save-tracker.ts; esto los muestra. `stored`: lo que dice el servidor.
 */
export function useDraft<V extends Record<string, string>>(key: string, stored: V, rules: DraftRules<V>) {
  const { saves } = useMenus();
  const [draft] = useState(() => saves.draft(key, stored, rules));
  const { value, problems } = useSyncExternalStore(draft.subscribe, draft.get, draft.get);
  const inputs = useRef(new Map<keyof V, HTMLTextAreaElement>());
  /** Con qué se empezó a editar: a eso vuelve Escape, aunque en el medio se haya guardado solo. */
  const opening = useRef("");

  const same = Object.values(stored).join("\u0000");
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `same` es lo que dice `stored`.
  useEffect(() => draft.adopt(stored), [draft, same]);
  useEffect(
    () =>
      draft.attach(() => {
        const [field] = Object.keys(draft.get().problems);
        const input = inputs.current.get(field as keyof V);
        input?.focus({ preventScroll: true });
        input?.scrollIntoView({ block: "center" });
      }),
    [draft],
  );

  /** `blank`: si puede quedar vacío; si no, al salir vuelve lo que tenía. */
  return (field: keyof V, { blank }: { blank: boolean }) => ({
    ref(input: HTMLTextAreaElement | null) {
      if (input) inputs.current.set(field, input);
      else inputs.current.delete(field);
    },
    value: value[field]!,
    error: problems[field] ?? null,
    onChange: (text: string) => draft.write(field, text),
    onFocus() {
      opening.current = draft.isValid(field) ? draft.get().value[field]! : draft.saved(field);
    },
    onDone: () => draft.tidy(field, blank),
    onCancel: () => draft.write(field, opening.current),
  });
}
