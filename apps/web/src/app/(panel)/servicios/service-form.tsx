"use client";

import {
  startTransition,
  useActionState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  DEFAULT_SERVICE_REMINDERS,
  MERCADOPAGO_TEXT as MP,
  SERVICE_TEXT,
  validateServiceReminders,
  type ServiceReminder,
} from "@nutri-bot/core";
import { useConfirm } from "@/components/confirm";
import { NumberInput } from "@/components/number-input";
import { Label } from "@/components/primitives/label";
import {
  MorphDialog,
  MorphDialogContent,
  MorphDialogDescription,
  MorphDialogHeader,
  MorphDialogTitle,
} from "@/components/primitives/morph-dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/primitives/sheet";
import { Switch } from "@/components/primitives/switch";
import { SegmentedControl } from "@/components/segmented-control";
import { Button, Field, FormError, Input, Textarea, cn, filledInputClass, filledSurfaceClass } from "@/components/ui";
import { notify } from "@/lib/notify";
import { useMediaQuery } from "@/lib/use-media-query";
import { useUnsavedChangesGuard } from "@/lib/use-unsaved-changes-guard";
import { saveServiceAction, type ServiceFormState } from "./actions";
import { RemindersEditor, reminderAmountSelector } from "./reminders-editor";

const T = SERVICE_TEXT;

export interface EditableService {
  id: string;
  name: string;
  description: string | null;
  price: string;
  durationMin: number;
  color: string;
  active: boolean;
  requiresDeposit: boolean;
  depositKind: "FIXED" | "PERCENT" | null;
  depositValue: string | null;
  prepInstructions: string | null;
  prepLeadHours: number | null;
  /** HU-013 (D4): el bot pide el motivo al reservar. */
  asksReason: boolean;
  /** HU-014: recordatorios del servicio (ya parseados con parseServiceReminders). */
  reminders: ServiceReminder[];
}

const LEAVE_OPTIONS = {
  title: T.leaveTitle,
  description: T.leaveDescription,
  confirmLabel: T.leave,
  cancelLabel: T.keepEditing,
};

/**
 * Formulario de servicio (HU-017b-2): diálogo que nace en el lugar del botón que lo abrió ("Editar" o
 * "Nuevo servicio") y se queda ahí; desde abajo en < 640 px. Campos rellenos y acento en negro. Si hay
 * cambios sin guardar, cerrarlo (X, Esc, tocar afuera, arrastrar) pregunta "¿Salir sin guardar?" con
 * "Seguir editando" como opción segura; salir de la página o recargar también avisa.
 */
export function ServiceSheet({
  open,
  onOpenChange,
  editing,
  title,
  description,
  currency,
  origin = null,
  mercadoPagoReady,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing?: EditableService;
  title: string;
  description: string;
  currency: string;
  /** Botón desde el que nace el diálogo. */
  origin?: HTMLElement | null;
  /** HU-023: hay una cuenta de Mercado Pago conectada (si no, nota bajo "Pide seña"). */
  mercadoPagoReady: boolean;
}) {
  const compact = useMediaQuery("(max-width: 639px)");
  const confirm = useConfirm();
  const [dirty, setDirty] = useState(false);
  const [formKey, setFormKey] = useState(0);
  useUnsavedChangesGuard(open && dirty, LEAVE_OPTIONS);

  // Cada apertura remonta el formulario: arranca con los datos guardados y sin cambios.
  useEffect(() => {
    if (open) {
      setFormKey((k) => k + 1);
      setDirty(false);
    }
  }, [open]);

  const requestOpenChange = useCallback(
    async (next: boolean) => {
      if (next || !dirty) {
        onOpenChange(next);
        return;
      }
      // `confirm` desde un handler (nunca dentro de una transición): ver useConfirm.
      if (await confirm({ ...LEAVE_OPTIONS, destructive: true })) onOpenChange(false);
    },
    [confirm, dirty, onOpenChange],
  );

  const form = (
    <ServiceForm
      key={formKey}
      editing={editing}
      currency={currency}
      mercadoPagoReady={mercadoPagoReady}
      onDirtyChange={setDirty}
      onDone={() => {
        setDirty(false);
        onOpenChange(false);
      }}
    />
  );

  if (compact) {
    return (
      <Sheet open={open} onOpenChange={(next) => void requestOpenChange(next)}>
        <SheetContent
          side="bottom"
          className="ink-accent bg-[#f9f8fa]"
          onOpenAutoFocus={(e) => {
            // En el celular el foco va al panel, no al primer campo: que no se abra el teclado solo.
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{description}</SheetDescription>
          </SheetHeader>
          {form}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <MorphDialog open={open} onOpenChange={(next) => void requestOpenChange(next)} origin={origin}>
      {/* anchor="origin": se transforma en el lugar del botón (no viaja al centro). */}
      <MorphDialogContent className="ink-accent w-[min(100%,36rem)] bg-[#f9f8fa]" closeSide="left" anchor="origin">
        <MorphDialogHeader className="min-h-10 justify-center pl-14 pr-0">
          <MorphDialogTitle className="truncate text-title-2 font-normal text-muted-foreground">{title}</MorphDialogTitle>
        </MorphDialogHeader>
        <MorphDialogDescription className="mt-4 px-1">{description}</MorphDialogDescription>
        {form}
      </MorphDialogContent>
    </MorphDialog>
  );
}

const initial: ServiceFormState = { ok: false };

/** Campo numérico relleno: `pr-12` deja lugar a la unidad (min, h, %, $) que NumberInput pone a la derecha. */
const FILLED_NUMBER = `${filledInputClass} pr-12`;
const FILLED_TEXTAREA = `${filledInputClass} h-auto py-3.5`;

// Colores del servicio (datos que se guardan, no tokens del sistema).
const PRESET_COLORS = ["#5aa832", "#2563eb", "#db2777", "#d97706", "#7c3aed", "#0891b2"];

/** Símbolo de la moneda para el campo de precio ("$", "US$", "€"). */
function currencySymbol(currency: string): string {
  try {
    const part = new Intl.NumberFormat("es-AR", { style: "currency", currency })
      .formatToParts(0)
      .find((p) => p.type === "currency");
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}

/** Lo que hay en el form, en un string comparable (para saber si hay cambios sin guardar). */
function snapshot(form: HTMLFormElement): string {
  return JSON.stringify([...new FormData(form).entries()].map(([k, v]) => [k, String(v)]));
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 px-1 text-subheadline font-normal text-muted-foreground">{legend}</legend>
      <div className="space-y-4 rounded-[1.25rem] bg-background p-4 more-contrast:border more-contrast:border-input">
        {children}
      </div>
    </fieldset>
  );
}

/** Fila con un switch: el texto a la izquierda, el switch a la derecha (44 px de alto). */
function SwitchRow({
  id,
  label,
  hint,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={id} className="text-callout font-medium">
          {label}
        </Label>
        {hint ? (
          <p id={`${id}-desc`} className="mt-0.5 text-footnote text-muted-foreground">
            {hint}
          </p>
        ) : null}
      </div>
      <Switch
        id={id}
        tone="brand"
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-describedby={hint ? `${id}-desc` : undefined}
      />
    </div>
  );
}

export function ServiceForm({
  editing,
  currency,
  mercadoPagoReady,
  onDone,
  onDirtyChange,
}: {
  editing?: EditableService;
  currency: string;
  mercadoPagoReady: boolean;
  onDone?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [state, action, pending] = useActionState(saveServiceAction, initial);
  const formRef = useRef<HTMLFormElement>(null);
  const initialSnapshot = useRef<string | null>(null);
  const [color, setColor] = useState(editing?.color ?? PRESET_COLORS[0]!);
  const [requiresDeposit, setRequiresDeposit] = useState(editing?.requiresDeposit ?? false);
  const [depositKind, setDepositKind] = useState<"PERCENT" | "FIXED">(editing?.depositKind ?? "PERCENT");
  const [hasPrep, setHasPrep] = useState(Boolean(editing?.prepInstructions));
  const [asksReason, setAsksReason] = useState(editing?.asksReason ?? true);
  const [showReminderErrors, setShowReminderErrors] = useState(false);
  const idBase = editing?.id ?? "nuevo";
  const symbol = currencySymbol(currency);

  // Foto de lo guardado al montar; después, cada cambio se compara contra ella.
  useLayoutEffect(() => {
    if (formRef.current) initialSnapshot.current = snapshot(formRef.current);
  }, []);
  const checkDirty = useCallback(() => {
    const form = formRef.current;
    if (!form || initialSnapshot.current === null) return;
    onDirtyChange?.(snapshot(form) !== initialSnapshot.current);
  }, [onDirtyChange]);
  // Los switches y el color son estado controlado: no disparan `input` en el form.
  useEffect(() => {
    checkDirty();
  }, [checkDirty, color, requiresDeposit, depositKind, hasPrep, asksReason]);

  useEffect(() => {
    if (state.ok) {
      notify.saved(editing ? "Servicio guardado" : "Servicio creado");
      onDone?.();
    }
    // Solo la identidad de `state`: cada action devuelve un objeto nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // Se despacha a mano (no `<form action>`) para que React 19 no resetee el form cuando vuelve un
  // error: lo tipeado tiene que quedar. Si la lista de recordatorios es inválida, no se envía y se
  // enfoca el primer número con error.
  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    let check: ReturnType<typeof validateServiceReminders>;
    try {
      check = validateServiceReminders(JSON.parse(String(formData.get("reminders") ?? "[]")));
    } catch {
      check = { ok: false, errors: [{ index: null, message: "" }] };
    }
    if (!check.ok) {
      setShowReminderErrors(true);
      const first = check.errors.find((err) => err.index !== null);
      if (first && first.index !== null) {
        form.querySelector<HTMLInputElement>(reminderAmountSelector(first.index))?.focus();
      }
      return;
    }
    startTransition(() => action(formData));
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      onInput={checkDirty}
      onChange={checkDirty}
      // Agregar o quitar un recordatorio son botones: se mira después de que el editor se actualice.
      onClickCapture={() => requestAnimationFrame(checkDirty)}
      className="mt-6 space-y-6"
    >
      {editing ? <input type="hidden" name="id" value={editing.id} /> : null}
      <input type="hidden" name="color" value={color} />

      <Group legend={T.groups.data}>
        <Field label="Nombre">
          <Input name="name" defaultValue={editing?.name} required minLength={2} autoComplete="off" className={filledInputClass} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Precio">
            <div className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 left-5 flex items-center text-callout text-muted-foreground"
              >
                {symbol}
              </span>
              <Input
                name="price"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                defaultValue={editing?.price}
                required
                aria-label={`Precio en ${symbol}`}
                className={`${filledInputClass} pl-11 tabular-nums`}
              />
            </div>
          </Field>
          <Field label="Duración">
            <NumberInput
              name="durationMin"
              unit="min"
              min={5}
              step={5}
              inputMode="numeric"
              defaultValue={editing?.durationMin ?? 30}
              required
              className={FILLED_NUMBER}
            />
          </Field>
        </div>
        <div>
          <p className="mb-1.5 block text-subheadline font-medium text-foreground" id={`${idBase}-color`}>
            Color en el calendario
          </p>
          <div role="group" aria-labelledby={`${idBase}-color`} className="flex flex-wrap items-center gap-2">
            {PRESET_COLORS.map((c) => {
              const selected = color.toLowerCase() === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Color ${c}`}
                  aria-pressed={selected}
                  className={cn(
                    "size-11 rounded-full ring-offset-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected && "ring-2 ring-foreground",
                  )}
                  style={{ background: c }}
                />
              );
            })}
            <label className={cn(filledSurfaceClass, "inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-callout hover:bg-[#e2e0e4]")}>
              Otro
              <input
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="size-6 cursor-pointer border-0 bg-transparent p-0"
              />
            </label>
          </div>
        </div>
        <Field label="Descripción (opcional)">
          <Textarea name="description" rows={2} defaultValue={editing?.description ?? ""} className={FILLED_TEXTAREA} />
        </Field>
      </Group>

      <Group legend={T.groups.deposit}>
        <SwitchRow
          id={`${idBase}-sena`}
          label="Pide seña para reservar por WhatsApp"
          checked={requiresDeposit}
          onCheckedChange={setRequiresDeposit}
        />
        {/* "0"/"1": la action no usa z.coerce.boolean() (Q17). */}
        <input type="hidden" name="requiresDeposit" value={requiresDeposit ? "1" : "0"} />
        {requiresDeposit && !mercadoPagoReady ? (
          // HU-023: solo avisa, no bloquea guardar.
          <p className="text-footnote text-muted-foreground">
            {MP.serviceFormNote}{" "}
            <Link
              href="/ajustes?tab=mercadopago"
              className="font-medium text-primary underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {MP.serviceFormNoteAction}
            </Link>
          </p>
        ) : null}
        {requiresDeposit ? (
          <div className="space-y-4">
            <SegmentedControl
              aria-label="Tipo de seña"
              value={depositKind}
              onValueChange={setDepositKind}
              size="lg"
              fullWidth
              options={[
                { value: "PERCENT", label: "Porcentaje" },
                { value: "FIXED", label: "Monto fijo" },
              ]}
            />
            <input type="hidden" name="depositKind" value={depositKind} />
            <Field label={depositKind === "PERCENT" ? "Porcentaje del precio" : "Monto de la seña"}>
              <NumberInput
                name="depositValue"
                unit={depositKind === "PERCENT" ? "%" : symbol}
                min={0}
                step="0.01"
                defaultValue={editing?.depositValue ?? ""}
                required
                className={FILLED_NUMBER}
              />
            </Field>
          </div>
        ) : null}
      </Group>

      <Group legend={T.groups.beforeAppointment}>
        <SwitchRow
          id={`${idBase}-recomendaciones`}
          label="Mandar recomendaciones"
          hint="Por ejemplo, para antropometría o bioimpedancia."
          checked={hasPrep}
          onCheckedChange={setHasPrep}
        />
        {hasPrep ? (
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <Field label="Recomendaciones" hint="Se manda por WhatsApp antes del turno.">
              <Textarea
                name="prepInstructions"
                rows={3}
                defaultValue={editing?.prepInstructions ?? ""}
                required
                placeholder="Ej: Vení en ayunas de 4 h y sin haber entrenado ese día."
                className={FILLED_TEXTAREA}
              />
            </Field>
            <Field label="Horas antes">
              <NumberInput
                name="prepLeadHours"
                unit="h"
                step={1}
                min={1}
                max={168}
                defaultValue={editing?.prepLeadHours ?? 24}
                required
                className={`${FILLED_NUMBER} w-28`}
              />
            </Field>
          </div>
        ) : (
          // Apagado: se manda vacío y la action borra las recomendaciones (Q17).
          <input type="hidden" name="prepInstructions" value="" />
        )}
      </Group>

      <Group legend={T.groups.reminders}>
        <RemindersEditor
          initial={editing?.reminders ?? DEFAULT_SERVICE_REMINDERS}
          serverErrors={state.reminderErrors}
          showErrors={showReminderErrors || Boolean(state.reminderErrors)}
          resetKey={0}
          idPrefix={idBase}
        />
      </Group>

      <Group legend={T.groups.onBooking}>
        <SwitchRow
          id={`${idBase}-pide-motivo`}
          label="Pedir motivo"
          hint="El bot le pide al paciente que cuente el motivo antes de confirmar el turno."
          checked={asksReason}
          onCheckedChange={setAsksReason}
        />
        <input type="hidden" name="asksReason" value={asksReason ? "1" : "0"} />
      </Group>

      {/* Sin "Servicio activo": lo cambia solo el switch "Lo ofrece el bot" de la tarjeta (Q17). */}
      <div className="space-y-3">
        <FormError message={state.ok ? undefined : state.error} />
        <Button type="submit" size="lg" loading={pending} className="w-full rounded-full">
          {pending ? "Guardando…" : editing ? "Guardar cambios" : "Crear servicio"}
        </Button>
      </div>
    </form>
  );
}
