"use client";

import { useEffect, useImperativeHandle, useRef, useState, useTransition, type FormEvent, type Ref } from "react";
import { Plus } from "lucide-react";
import { addTemplateMealAction } from "@/app/(panel)/plantillas/actions";
import { SAVE_ERROR } from "@/app/(panel)/plantillas/save-tracker";
import { Button, Input, cn } from "@/components/ui";
import { useUnsent } from "@/lib/track-save";
import { QUIET_BUTTON } from "./add-food";

/** Las de siempre, a un toque. */
const USUAL = ["Desayuno", "Colación", "Almuerzo", "Merienda", "Cena"];

/** Agrega la comida, o dice qué falta: la action ignora un nombre en blanco sin avisar. */
export async function addMealNamed(
  templateId: string,
  name: string,
  add: (formData: FormData) => Promise<void>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const clean = name.trim();
  if (!clean) return { ok: false, error: "Poné un nombre." };
  const form = new FormData();
  form.set("templateId", templateId);
  form.set("name", clean);
  await add(form);
  return { ok: true };
}

/** La próxima comida, en el lugar donde va a quedar. En un menú sin comidas ya está abierto: es lo primero que hay que hacer. */
export function AddMeal({ ref, templateId, names, onAdded }: {
  /** Lo abre desde otro lado. */
  ref?: Ref<{ open: () => void }>;
  templateId: string;
  /** Las que ya tiene. */
  names: readonly string[];
  /** Se llama antes de que la nueva aparezca. */
  onAdded: () => void;
}) {
  const first = names.length === 0;
  const [opened, setOpened] = useState(false);
  const open = opened || first;
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useImperativeHandle(ref, () => ({ open: () => setOpened(true) }), []);
  useEffect(() => {
    if (!opened) return;
    inputRef.current?.focus({ preventScroll: true });
    inputRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [opened]);

  const has = (usual: string) => names.some((other) => other.localeCompare(usual, "es", { sensitivity: "base" }) === 0);

  const unsent = (wanted: string) => ({
    lost: `No se agregó la comida «${wanted.trim()}».`,
    action: "Agregar",
    send: () => addMealNamed(templateId, wanted, addTemplateMealAction),
  });
  const send = useUnsent(
    `${templateId}/agregar-comida`,
    () => (open && name.trim() ? unsent(name) : null),
    () => {
      setError("Todavía no la agregaste. Tocá Agregar, o borrá el nombre.");
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.scrollIntoView({ block: "center" });
    },
  );

  function add(wanted: string) {
    if (adding !== null) return;
    if (!wanted.trim()) return setError("Poné un nombre.");
    setAdding(wanted);
    startTransition(async () => {
      onAdded();
      const result = await send(unsent(wanted));
      setAdding(null);
      if (!result.ok) {
        setError(result.error ?? SAVE_ERROR);
        inputRef.current?.focus();
        return;
      }
      setName("");
      setError(null);
      setOpened(false);
    });
  }

  function close() {
    setOpened(false);
    setName("");
    setError(null);
    requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }));
  }

  if (!open) {
    return (
      <div data-part className="border-t border-border py-3">
        <Button ref={buttonRef} data-tool type="button" variant="ghost" onClick={() => setOpened(true)} className={cn(QUIET_BUTTON, "-ml-2.5")}>
          <Plus aria-hidden />
          Agregar comida
        </Button>
      </div>
    );
  }
  return (
    <section data-part aria-label="Agregar una comida" className="border-t border-border pb-5 pt-5">
      <div data-tool className="animate-fade-in">
        <h3 className={first ? "text-title-3 font-semibold" : "text-body font-semibold leading-6"}>
          {first ? "¿Con qué comida empieza el día?" : "¿Qué comida sigue?"}
        </h3>
        {first ? <p className="mt-0.5 text-body text-muted-foreground">Tocá una para empezar; después le agregás los alimentos.</p> : null}
        <div className="mt-3 flex flex-wrap gap-2">
          {USUAL.filter((usual) => !has(usual)).map((usual) => (
            <Button key={usual} type="button" variant="secondary" disabled={adding !== null} loading={adding === usual} onClick={() => add(usual)} className="rounded-full px-4 max-md:h-11">
              {usual}
            </Button>
          ))}
        </div>
        <form
          noValidate
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            add(name);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape" || first) return;
            event.preventDefault();
            close();
          }}
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          <Input
            ref={inputRef}
            aria-label="Nombre de la comida nueva"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "add-meal-error" : undefined}
            value={name}
            maxLength={60}
            autoComplete="off"
            enterKeyHint="done"
            placeholder={first ? "O escribí otra" : "Otra comida"}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            className="w-56 rounded-full px-4 max-md:h-11 max-md:flex-1"
          />
          {name.trim() ? (
            <Button type="submit" loading={adding === name} className="animate-fade-in rounded-full px-4 max-md:h-11">Agregar</Button>
          ) : null}
          {first ? null : (
            <Button type="button" variant="ghost" onClick={close} className={QUIET_BUTTON}>Cancelar</Button>
          )}
          {error ? <p id="add-meal-error" role="alert" className="w-full text-footnote text-destructive">{error}</p> : null}
        </form>
      </div>
    </section>
  );
}
