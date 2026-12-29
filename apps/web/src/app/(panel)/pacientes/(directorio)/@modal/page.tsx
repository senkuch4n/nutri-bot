import { PatientListOnTop } from "../../patient-record-modal";

/** En `/pacientes` no hay nada abierto. Sin esta página, el slot dejaría puesto el modal al volver a la lista. */
export default function NoPatientOpen() {
  return <PatientListOnTop />;
}
