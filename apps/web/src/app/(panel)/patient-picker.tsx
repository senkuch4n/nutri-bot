"use client";

import { useId, useMemo, useState, type ReactNode, type Ref } from "react";
import { ChevronDown, Plus, Search } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import {
  AGENDA_TEXT,
  HIDDEN_NUMBER_TEXT,
  PATIENT_SUMMARY_TEXT,
  PHONE_INPUT_TEXT,
  firstName,
  formatPhone,
  matchesPatientQuery,
  parsePhoneInput,
  recentPatients,
  repeatedPatientNames,
} from "@nutri-bot/core";
import { BlurredPhone } from "@/components/blurred-phone";
import { SmoothSwap } from "@/components/smooth-swap";
import { Button, Field, Input, cn, filledInputClass } from "@/components/ui";
import { fades, springs } from "@/lib/motion";
import type { AppointmentPatientOption } from "./actions";
import { PatientAvatar } from "./pacientes/patient-card";

const T = AGENDA_TEXT.create;
const MAX_RESULTS = 8;
/** Con el buscador vacío y "Ver recientes" abierto: las de actividad más reciente; al resto se llega escribiendo. */
const MAX_RECENT = 5;
const UNNAMED = "Sin nombre";
/** Campo sobre la nube: blanco translúcido en vez de gris. */
const CLOUD_INPUT = `${filledInputClass} bg-white/75 placeholder:text-foreground/60`;

/** Para quién es el turno: buscando, una paciente existente o una nueva (nombre + teléfono escrito a mano). */
export type PatientChoice =
  | { kind: "search" }
  | { kind: "existing"; option: AppointmentPatientOption }
  | { kind: "new"; name: string; phone: string };

/** Nombre a mostrar de una opción (igual que patientDisplayName en el servidor). */
export function optionLabel(o: Pick<AppointmentPatientOption, "name" | "phoneLabel">): string {
  return o.name ?? o.phoneLabel ?? UNNAMED;
}

/** ¿Alcanza para crear el turno? (los errores se muestran recién al intentar o al salir del campo). */
export function patientChoiceReady(choice: PatientChoice): boolean {
  if (choice.kind === "existing") return true;
  if (choice.kind === "new") return choice.name.trim().length >= 2 && parsePhoneInput(choice.phone).ok;
  return false;
}

/** Lo que identifica a una paciente además del nombre: la edad y el teléfono, con el medio desenfocado. */
export function PatientIdentity({ option: o }: { option: Pick<AppointmentPatientOption, "ageYears" | "phoneLabel"> }) {
  return (
    <>
      {o.ageYears === null ? null : `${PATIENT_SUMMARY_TEXT.ageYears(o.ageYears)} · `}
      {o.phoneLabel ? <BlurredPhone label={o.phoneLabel} /> : HIDDEN_NUMBER_TEXT}
    </>
  );
}

/**
 * "¿Para quién?" de "Nuevo turno" (HU-017b-1, SDD 5.2). Buscador con patrón combobox (↑/↓ mueven,
 * Enter elige, Esc borra la búsqueda) sobre la lista que se cargó al abrir. "Paciente nueva" pide el
 * nombre y el WhatsApp en formato libre, con la vista previa del número y el aviso si ya es de otra.
 */
export function PatientPicker({
  options,
  loadError,
  onRetry,
  choice,
  onChange,
  showErrors,
  searchRef,
}: {
  /** null = cargando. */
  options: AppointmentPatientOption[] | null;
  loadError: boolean;
  onRetry: () => void;
  choice: PatientChoice;
  onChange: (choice: PatientChoice) => void;
  /** Se intentó crear: se muestran los errores de "Paciente nueva". */
  showErrors: boolean;
  searchRef?: Ref<HTMLInputElement>;
}) {
  let content: ReactNode;
  if (choice.kind === "existing") {
    const o = choice.option;
    content = (
      <div className="flex min-h-[3.25rem] items-center gap-3">
        <PatientAvatar patientId={o.id} initials={o.initials || "?"} />
        <p className="min-w-0 flex-1">
          <span className="block truncate text-headline">{optionLabel(o)}</span>
          <span className="block text-footnote tabular-nums text-foreground/75">
            <PatientIdentity option={o} />
          </span>
        </p>
        <Button type="button" variant="plain" size="sm" onClick={() => onChange({ kind: "search" })}>
          {T.change}
        </Button>
      </div>
    );
  } else if (choice.kind === "new") {
    content = <NewPatientFields choice={choice} options={options ?? []} onChange={onChange} showErrors={showErrors} />;
  } else {
    content = <PatientSearch options={options} loadError={loadError} onRetry={onRetry} onChange={onChange} searchRef={searchRef} />;
  }
  return <SmoothSwap id={choice.kind}>{content}</SmoothSwap>;
}

export function PatientSearch({
  options,
  loadError,
  onRetry,
  onChange,
  searchRef,
  initialQuery = "",
}: {
  options: AppointmentPatientOption[] | null;
  loadError: boolean;
  onRetry: () => void;
  initialQuery?: string;
  onChange: (choice: PatientChoice) => void;
  searchRef?: Ref<HTMLInputElement>;
}) {
  const id = useId();
  const listId = `${id}-lista`;
  const [query, setQuery] = useState(initialQuery);
  const [active, setActive] = useState(0);
  // Las recientes quedan escondidas hasta que se piden ("Ver recientes" o flecha abajo en el buscador vacío).
  const [showRecent, setShowRecent] = useState(false);

  const results = useMemo(() => {
    if (!options) return [];
    if (!query.trim()) return showRecent ? recentPatients(options, MAX_RECENT) : [];
    return options.filter((o) => matchesPatientQuery(o, query)).slice(0, MAX_RESULTS);
  }, [options, query, showRecent]);
  const repeated = useMemo(() => repeatedPatientNames(options ?? []), [options]);
  const hasRecent = options !== null && recentPatients(options, 1).length > 0;
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  function startNew() {
    const q = query.trim();
    const isPhone = /^[\d\s+\-().]+$/.test(q);
    onChange({ kind: "new", name: isPhone ? "" : q, phone: isPhone ? q : "" });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && !query.trim() && !showRecent && hasRecent) {
      e.preventDefault();
      setShowRecent(true);
      setActive(0);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(activeIndex + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(activeIndex - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault(); // nunca manda el formulario desde el buscador
      const option = results[activeIndex];
      if (option) onChange({ kind: "existing", option });
    } else if (e.key === "Escape" && query) {
      // Esc con texto borra la búsqueda (el modal no se cierra: keepOpenWhileSearching); sin texto, cierra.
      e.preventDefault();
      setQuery("");
      setActive(0);
    }
  }

  const expanded = options !== null && results.length > 0;

  return (
    <div className="space-y-2">
      <label htmlFor={`${id}-buscar`} className="sr-only">
        {T.searchLabel}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          ref={searchRef}
          id={`${id}-buscar`}
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded ? `${id}-op-${results[activeIndex]?.id}` : undefined}
          autoComplete="off"
          enterKeyHint="search"
          placeholder={T.searchPlaceholder}
          className={`${CLOUD_INPUT} pl-12 [&::-webkit-search-cancel-button]:appearance-none`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>

      {options === null ? (
        loadError ? (
          <div className="flex flex-wrap items-center gap-2 text-callout" role="alert">
            <span className="text-destructive">No se pudieron cargar las pacientes.</span>
            <Button type="button" variant="plain" size="sm" onClick={onRetry}>
              Probar de nuevo
            </Button>
          </div>
        ) : (
          <p role="status" className="text-callout text-muted-foreground">
            Cargando pacientes…
          </p>
        )
      ) : (
        <>
          <ul
            id={listId}
            role="listbox"
            aria-label={query.trim() ? T.who : T.recent}
            className="relative -mx-1 space-y-0.5 empty:hidden"
          >
            <AnimatePresence initial={false} mode="popLayout">
              {results.map((o, i) => (
                <m.li
                  key={o.id}
                  id={`${id}-op-${o.id}`}
                  layout="position"
                  layoutDependency={results}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0, transition: { ...springs.standard, delay: i * 0.03 } }}
                  exit={{ opacity: 0, pointerEvents: "none", transition: fades.fast }}
                  transition={springs.quick}
                  role="option"
                  aria-selected={i === activeIndex}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors duration-hover",
                    i === activeIndex && "bg-white/70",
                  )}
                  // mousedown: elige antes de que el input pierda el foco.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onChange({ kind: "existing", option: o })}
                  onMouseMove={() => i !== activeIndex && setActive(i)}
                >
                  <PatientAvatar patientId={o.id} initials={o.initials || "?"} className="size-10" />
                  <OptionText option={o} repeated={repeated.has(o.searchName)} />
                </m.li>
              ))}
            </AnimatePresence>
          </ul>
          {query.trim() && results.length === 0 ? (
            <m.p
              role="status"
              className="text-callout text-muted-foreground"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={fades.scrim}
            >
              {T.noResults(query.trim())}
            </m.p>
          ) : null}
          <m.div
            layout="position"
            layoutDependency={results}
            transition={springs.quick}
            className="flex min-h-10 items-center justify-between gap-2"
          >
            {!query.trim() && hasRecent ? (
              <button
                type="button"
                aria-expanded={showRecent}
                aria-controls={listId}
                onClick={() => {
                  setShowRecent((v) => !v);
                  setActive(0);
                }}
                className="inline-flex min-h-9 items-center gap-1 rounded-full px-2 text-footnote font-medium text-foreground/75 press-none transition-colors duration-hover hover:bg-overlay-hover hover:text-foreground pressed:bg-overlay-pressed focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                {showRecent ? T.recent : "Ver recientes"}
                <ChevronDown
                  className={cn("size-3.5 transition-transform duration-hover", showRecent && "rotate-180")}
                  strokeWidth={2}
                  aria-hidden
                />
              </button>
            ) : null}
            <Button type="button" variant="ghost" className="ml-auto h-10 rounded-full bg-white/75 px-4 hover:bg-white" onClick={startNew}>
              <Plus aria-hidden />
              {T.newPatient}
            </Button>
          </m.div>
        </>
      )}
    </div>
  );
}

function OptionText({ option: o, repeated }: { option: AppointmentPatientOption; repeated: boolean }) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-callout font-semibold">{optionLabel(o)}</span>
      {/* Dos con el mismo nombre se distinguen por la edad y el final del teléfono; al apuntarlo se lee entero. */}
      {repeated ? (
        <span className="block truncate text-footnote font-medium tabular-nums">
          <PatientIdentity option={o} />
        </span>
      ) : null}
      {o.name ? (
        <span className="block truncate text-footnote text-foreground/70">
          {repeated || !o.phoneLabel ? null : (
            <>
              <BlurredPhone label={o.phoneLabel} />
              {o.statusLine ? " · " : ""}
            </>
          )}
          {o.statusLine}
        </span>
      ) : null}
    </span>
  );
}

function NewPatientFields({
  choice,
  options,
  onChange,
  showErrors,
}: {
  choice: { kind: "new"; name: string; phone: string };
  options: AppointmentPatientOption[];
  onChange: (choice: PatientChoice) => void;
  showErrors: boolean;
}) {
  const id = useId();
  const [nameTouched, setNameTouched] = useState(false);
  const [phoneTouched, setPhoneTouched] = useState(false);
  const parsed = parsePhoneInput(choice.phone);
  const existing = parsed.ok ? options.find((o) => o.phoneDigits === parsed.digits) : undefined;

  const nameError =
    (showErrors || (nameTouched && choice.name !== "")) && choice.name.trim().length < 2 ? T.nameRequired : undefined;
  const phoneError =
    (showErrors || (phoneTouched && choice.phone !== "")) && !parsed.ok ? PHONE_INPUT_TEXT[parsed.error] : undefined;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-callout font-semibold">{T.newPatient}</p>
        <Button type="button" variant="plain" size="sm" onClick={() => onChange({ kind: "search" })}>
          {T.change}
        </Button>
      </div>
      <Field label={T.nameLabel} error={nameError}>
        <Input
          className={CLOUD_INPUT}
          autoComplete="name"
          value={choice.name}
          aria-invalid={nameError ? true : undefined}
          onChange={(e) => onChange({ ...choice, name: e.target.value })}
          onBlur={() => setNameTouched(true)}
        />
      </Field>
      <div>
        <Field label={T.phoneLabel} error={phoneError} hint={PHONE_INPUT_TEXT.foreignHint}>
          <Input
            className={CLOUD_INPUT}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={choice.phone}
            aria-invalid={phoneError ? true : undefined}
            aria-describedby={`${id}-vista`}
            onChange={(e) => onChange({ ...choice, phone: e.target.value })}
            onBlur={() => setPhoneTouched(true)}
          />
        </Field>
        <div id={`${id}-vista`} aria-live="polite" className="mt-2 space-y-2 text-callout">
          {parsed.ok ? <p>{PHONE_INPUT_TEXT.confirmationPreview(formatPhone(parsed.digits))}</p> : null}
          {existing ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-warning-muted px-3 py-2">
              <span className="text-warning">{T.existing(optionLabel(existing))}</span>
              <Button
                type="button"
                variant="plain"
                size="sm"
                onClick={() => onChange({ kind: "existing", option: existing })}
              >
                {T.chooseExisting(firstName(existing.name) ?? optionLabel(existing))}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
