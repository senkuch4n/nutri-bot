"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Check, Plus } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import type { Weekday } from "@nutri-bot/core";
import { addTemplateMealItemAction } from "@/app/(panel)/plantillas/actions";
import { SAVE_ERROR } from "@/app/(panel)/plantillas/save-tracker";
import type { TemplateMeal } from "@/app/(panel)/plantillas/template-view";
import { useFoodQuantity } from "@/components/food-measures/add-food-form";
import { FoodPicker } from "@/components/food-picker";
import { MorphModal } from "@/components/morph-modal";
import { SegmentedControl } from "@/components/segmented-control";
import { Button, Field, Input, cn } from "@/components/ui";
import { useUnsent, type Unsent } from "@/lib/track-save";
import { AddRecipe } from "./add-recipe";
import { useOpenHeight } from "./use-open-height";

/** Acción secundaria de lo que se está editando: gris hasta que se la apunta. En el teléfono, 44 px. */
export const QUIET_BUTTON =
  "rounded-full px-2.5 text-muted-foreground hover:bg-overlay-hover hover:text-foreground max-md:h-11 more-contrast:text-foreground";

type Adding = "food" | "recipe" | "text";

interface Target {
  templateId: string;
  mealId: string;
  /** "" = todos los días. */
  weekday: string;
}

/** Sumar algo a una comida: el botón se transforma en un modal donde se elige un alimento, una receta o un texto libre. */
export function AddFood({ templateId, meal, day, weekday, where }: {
  templateId: string;
  meal: TemplateMeal;
  /** Día elegido de una semana; null si el menú es un solo día. */
  day: Weekday | null;
  weekday: string;
  where: string;
}) {
  const target = { templateId, mealId: meal.id, weekday };
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<Adding>("food");
  // Las recetas se piden recién cuando se las mira.
  const [sawRecipes, setSawRecipes] = useState(false);
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  /** Cada vez que se abre es una sesión nueva. Al cerrarlo a propósito lo escrito se deja: no hay nada que avisar. */
  const [session, setSession] = useState<Session>({ id: 0, isOpen: false });
  const show = (next: Adding) => {
    if (next === "recipe") setSawRecipes(true);
    setAdding(next);
  };
  const start = () => {
    // Safari no enfoca un botón al tocarlo, y al cerrar el foco vuelve ahí.
    button?.focus({ preventScroll: true });
    setSession({ id: session.id + 1, isOpen: true });
    setAdding("food");
    setSawRecipes(false);
    setOpen(true);
  };
  const close = () => {
    session.isOpen = false;
    setOpen(false);
  };
  const focusField = () =>
    panelRef.current?.querySelector<HTMLInputElement>("[data-add-panel]:not([hidden]) input:not([type=hidden])")?.focus({ preventScroll: true });
  // Al pasar de una opción a otra; al abrir lo hace el modal.
  useEffect(focusField, [adding]);

  return (
    <div data-tool className="pt-0.5">
      <Button
        ref={setButton}
        data-add-to-meal
        type="button"
        variant="ghost"
        aria-label={`Agregar a ${where}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={start}
        className={cn(QUIET_BUTTON, "-ml-2.5")}
      >
        <Plus aria-hidden />
        Agregar
      </Button>
      <MorphModal open={open} onClose={close} origin={button} title={`Agregar a ${where}`} onOpenAutoFocus={focusField} className="w-[min(100%,40rem)] [--tall:42rem]">
        <div key={session.id} ref={panelRef} className="flex min-h-0 flex-1 flex-col pt-4">
          <SegmentedControl
            aria-label="Qué agregar"
            value={adding}
            onValueChange={show}
            options={[{ value: "food", label: "Alimento" }, { value: "recipe", label: "Receta" }, { value: "text", label: "Texto libre" }]}
            className="mb-4 shrink-0 self-start max-md:h-11"
          />
          {/* Quedan armados: pasar de uno al otro no borra lo elegido. */}
          <FoodForm {...target} where={where} session={session} hidden={adding !== "food"} onShow={() => show("food")} />
          {sawRecipes ? <AddRecipe templateId={templateId} meal={meal} day={day} hidden={adding !== "recipe"} /> : null}
          <TextForm {...target} where={where} session={session} hidden={adding !== "text"} onShow={() => show("text")} />
        </div>
      </MorphModal>
    </div>
  );
}

interface Session {
  id: number;
  isOpen: boolean;
}
interface FormProps extends Target {
  where: string;
  session: Session;
  hidden: boolean;
  /** Lo trae a la vista: hay algo sin agregar. */
  onShow: () => void;
}
interface Problem {
  /** El campo: `main` es el alimento, o el texto. */
  at: "main" | "grams";
  text: string;
}

/**
 * Manda el formulario y lo deja listo para sumar otro; si no se guardó, dice por qué y lo escrito se queda. `what`: lo que se está por
 * agregar, "" si todavía no hay nada.
 */
function useAddItem({ templateId, mealId, weekday, where, session, onShow }: FormProps, kind: string, rules: {
  what: (form: HTMLFormElement) => string;
  check: (form: HTMLFormElement) => Problem | null;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  /** Lo último que se sumó: la comida queda atrás del modal. */
  const [added, setAdded] = useState("");
  const [pending, startTransition] = useTransition();
  const focus = (at: Problem["at"] = "main") =>
    formRef.current?.querySelector<HTMLInputElement>(at === "grams" ? "input[name=quantityGrams]" : "input:not([type=hidden])")?.focus();

  const unsent = (form: HTMLFormElement): Unsent => {
    const wrong = rules.check(form);
    const data = new FormData(form);
    for (const [name, value] of Object.entries({ templateId, mealId, weekday })) data.set(name, value);
    return {
      lost: `No se agregó «${rules.what(form)}» a ${where}.`,
      action: "Agregar",
      send: async () => (wrong ? { ok: false, error: wrong.text } : ((await addTemplateMealItemAction(data)) ?? { ok: true })),
    };
  };
  const send = useUnsent(
    `${templateId}/${mealId}/agregar-${kind}-${weekday}`,
    () => (session.isOpen && formRef.current && rules.what(formRef.current) ? unsent(formRef.current) : null),
    () => {
      onShow();
      setProblem({ at: "main", text: "Todavía no lo agregaste. Tocá Agregar, o Cerrar para dejarlo." });
      requestAnimationFrame(() => {
        focus();
        formRef.current?.scrollIntoView({ block: "center" });
      });
    },
  );

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const wrong = rules.check(form);
    setProblem(wrong);
    if (wrong) return focus(wrong.at);
    const what = rules.what(form);
    setAdded("");
    startTransition(async () => {
      const result = await send(unsent(form));
      if (!result.ok) return setProblem({ at: "main", text: result.error ?? SAVE_ERROR });
      form.reset();
      setAdded(what);
      focus();
    });
  }
  const errorAt = (at: Problem["at"]) => (problem?.at === at ? problem.text : undefined);
  return { formRef, errorAt, clear: () => setProblem(null), pending, added, onSubmit };
}

const FIELD = "max-md:h-11";
/** Ocupa el modal, con el botón siempre abajo. El margen deja lugar para el contorno del foco. */
const FORM = "-mx-1 min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-1 [&:not([hidden])]:flex";

function FoodForm(props: FormProps) {
  const { formRef, errorAt, clear, pending, added, onSubmit } = useAddItem(props, "alimento", {
    what: (form) => (new FormData(form).get("foodId") ? form.querySelector<HTMLInputElement>("[role=combobox]")!.value : ""),
    check(form) {
      if (!new FormData(form).get("foodId")) return { at: "main", text: "Elegí un alimento de la lista." };
      const grams = form.querySelector<HTMLInputElement>("input[name=quantityGrams]");
      const wrong = grams && gramsError(grams.value, grams.validity.badInput);
      return wrong ? { at: "grams", text: wrong } : null;
    },
  });
  const { foodId, onFoodChange, quantity, dialog } = useFoodQuantity(formRef, errorAt("grams"));
  const height = useOpenHeight();
  // Elegido el alimento, lo que sigue es cuánto: «arroz, Enter, 150, Enter».
  useEffect(() => {
    if (foodId) formRef.current?.querySelector<HTMLInputElement>("input[name=quantityGrams]")?.focus({ preventScroll: true });
  }, [foodId, formRef]);
  return (
    <>
      <form ref={formRef} onSubmit={onSubmit} onInput={clear} hidden={props.hidden} noValidate data-add-panel className={FORM}>
        <Field label="Alimento" error={errorAt("main")}>
          <div className="[&_[role=listbox]:empty+p]:border-t-0 [&_[role=listbox]:empty]:hidden [&_[role=listbox]]:max-h-[min(20rem,38dvh)] max-md:[&_input]:h-11">
            <FoodPicker
              name="foodId"
              freeOption={false}
              onValueChange={(id) => {
                if (id) clear();
                onFoodChange(id);
              }}
            />
          </div>
        </Field>
        <AnimatePresence initial={false}>
          {foodId ? (
            <m.div key="quantity" initial={height.shut} animate={height.open} exit={height.shut} transition={height.transition}>
              <div className="space-y-4 max-md:[&_button]:min-h-11 max-md:[&_input]:h-11">
                {quantity}
                <Field label="Nota" hint="Opcional">
                  <Input name="notes" autoComplete="off" />
                </Field>
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>
        <Submit pending={pending} added={added} />
      </form>
      {dialog}
    </>
  );
}

function TextForm(props: FormProps) {
  const { formRef, errorAt, clear, pending, added, onSubmit } = useAddItem(props, "texto", {
    what: (form) => String(new FormData(form).get("customLabel")).trim(),
    check(form) {
      const missing = freeTextError(new FormData(form));
      return missing ? { at: "main", text: missing } : null;
    },
  });
  const error = errorAt("main");
  return (
    <form ref={formRef} onSubmit={onSubmit} onInput={clear} hidden={props.hidden} noValidate data-add-panel className={FORM}>
      <Field label="Texto libre" hint="Sin kcal: no suma al día." error={error}>
        <Input name="customLabel" autoComplete="off" placeholder="Ej: Ensalada a gusto" aria-invalid={error ? true : undefined} className={FIELD} />
      </Field>
      <Field label="Nota" hint="Opcional">
        <Input name="notes" autoComplete="off" className={FIELD} />
      </Field>
      <Submit pending={pending} added={added} />
    </form>
  );
}

const Submit = ({ pending, added }: { pending: boolean; added: string }) => (
  <div className="sticky bottom-0 mt-auto flex shrink-0 items-center gap-3 bg-background pt-3">
    <p role="status" className="min-w-0 flex-1 text-subheadline text-muted-foreground">
      {added ? (
        <span className="flex animate-fade-in items-center gap-1.5">
          <Check aria-hidden strokeWidth={2.25} className="size-4 shrink-0 text-success" />
          <span className="min-w-0 truncate">Se agregó {added}</span>
        </span>
      ) : null}
    </p>
    <Button type="submit" loading={pending} className="rounded-full px-4 max-md:h-11">
      {pending ? "Agregando…" : "Agregar"}
    </Button>
  </div>
);

/**
 * Por qué no valen los gramos escritos; null si se pueden mandar. Es lo que pedía el campo del formulario anterior (número, desde 0, de a 1);
 * vacío es "sin cantidad". `unreadable`: hay algo escrito que no es un número, y el navegador da "".
 */
export function gramsError(value: string, unreadable: boolean): string | null {
  if (unreadable) return "Escribí la cantidad con números.";
  if (value === "") return null;
  const grams = Number(value);
  if (!Number.isFinite(grams)) return "Escribí la cantidad con números.";
  if (grams < 0) return "La cantidad no puede ser negativa.";
  return Number.isInteger(grams) ? null : "Poné gramos enteros, sin decimales.";
}

/** En blanco, qué falta: la action lo ignora sin avisar. */
export function freeTextError(formData: FormData): string | null {
  return String(formData.get("customLabel") ?? "").trim() ? null : "Escribí el texto.";
}
