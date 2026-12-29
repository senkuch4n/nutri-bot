"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { AppointmentPatientOption } from "../../actions";
import { NewAppointmentModal, type ServiceOption } from "../../new-appointment-modal";

export interface AppointmentSetup {
  services: ServiceOption[];
  tz: string;
  todayKey: string;
  patient: AppointmentPatientOption;
}

const ScheduleContext = createContext<(() => void) | null>(null);

/** Abre «Agendar turno» con la paciente ya elegida; null si no se puede (archivada o contacto que no es persona). */
export const useScheduleAppointment = () => useContext(ScheduleContext);

/** Un solo modal de turno para toda la ficha: lo abren el encabezado y el final de la curva. */
export function ScheduleAppointmentProvider({ setup, children }: { setup: AppointmentSetup | null; children: ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const schedule = useMemo(() => (setup ? () => setOpen(true) : null), [setup]);
  return (
    <ScheduleContext.Provider value={schedule}>
      {children}
      {setup ? (
        <NewAppointmentModal
          open={open}
          onClose={() => setOpen(false)}
          onCreated={() => router.refresh()}
          services={setup.services}
          tz={setup.tz}
          todayKey={setup.todayKey}
          initialPatient={setup.patient}
        />
      ) : null}
    </ScheduleContext.Provider>
  );
}
