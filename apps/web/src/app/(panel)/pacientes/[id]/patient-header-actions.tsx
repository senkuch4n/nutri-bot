"use client";

import { Archive, ArchiveRestore, History, Pencil, Plus, Stethoscope } from "lucide-react";
import { PATIENT_ARCHIVE_TEXT, PATIENT_SUMMARY_TEXT } from "@nutri-bot/core";
import { MoreActionsMenu } from "@/components/more-actions-menu";
import { Button, ButtonLink } from "@/components/ui";
import { cn } from "@/lib/utils";
import { NewConsultationButton } from "./consultation-date-sheet";
import { useEditPatient } from "./edit-patient-sheet";
import { useArchivePatient, useUnarchivePatient } from "./patient-archive-controls";
import { usePatientTabs } from "./patient-tabs";
import { useScheduleAppointment } from "./schedule-appointment";

const T = PATIENT_SUMMARY_TEXT;

const strong = "rounded-full max-sm:flex-1 bg-foreground text-background hover:bg-foreground/85 pressed:bg-foreground/75";
const quiet = "rounded-full px-3.5 font-normal hover:bg-black/[0.05] max-sm:flex-1 max-sm:bg-black/[0.04]";

/** Acciones del encabezado de la ficha: una sola fuerte (la consulta), WhatsApp y «Agendar turno» al lado, y en «Más
 *  opciones» editar, ver el historial y archivar. */
export function PatientHeaderActions({
  patientId,
  name,
  contactLabel,
  archived,
  pendingBlockedText,
  chatUrl,
  todayKey,
  todayConsultationId,
}: {
  patientId: string;
  name: string | null;
  contactLabel: string;
  archived: boolean;
  pendingBlockedText: string | null;
  chatUrl: string | null;
  todayKey: string;
  /** Consulta de hoy (pickConsultationForDay entre las de hoy), o null. */
  todayConsultationId: string | null;
}) {
  const editPatient = useEditPatient();
  const schedule = useScheduleAppointment();
  const { go } = usePatientTabs();
  const archive = useArchivePatient({ patientId, name, contactLabel, pendingBlockedText });
  const { unarchive } = useUnarchivePatient(patientId);

  return (
    <div className="flex flex-wrap items-center gap-2 max-sm:w-full sm:gap-1">
      {chatUrl ? (
        <ButtonLink href={chatUrl} target="_blank" rel="noopener noreferrer" variant="ghost" className={quiet}>
          {T.whatsapp}
          <span className="sr-only"> {T.opensInNewTab}</span>
        </ButtonLink>
      ) : null}
      {schedule ? (
        <Button variant="ghost" className={quiet} onClick={schedule}>
          {T.scheduleAppointment}
        </Button>
      ) : null}
      {todayConsultationId ? (
        <ButtonLink href={`/pacientes/${patientId}/consultas/${todayConsultationId}`} className={cn(strong, "sm:ml-1")}>
          <Stethoscope aria-hidden />
          {T.openTodayConsultation}
        </ButtonLink>
      ) : (
        <NewConsultationButton
          patientId={patientId}
          todayKey={todayKey}
          trigger={
            <Button type="button" className={cn(strong, "sm:ml-1")}>
              <Plus aria-hidden />
              {T.newConsultation}
            </Button>
          }
        />
      )}
      <MoreActionsMenu
        className="rounded-full"
        actions={[
          { key: "editar", label: T.editData, icon: <Pencil />, onSelect: editPatient },
          { key: "historial", label: T.viewHistory, icon: <History />, onSelect: () => go({ tab: "historial" }) },
          archived
            ? { key: "desarchivar", label: PATIENT_ARCHIVE_TEXT.menuUnarchive, icon: <ArchiveRestore />, onSelect: unarchive }
            : { key: "archivar", label: T.archive, icon: <Archive />, onSelect: archive },
        ]}
      />
    </div>
  );
}
