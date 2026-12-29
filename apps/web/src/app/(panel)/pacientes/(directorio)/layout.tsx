/** Lista de pacientes + el slot `@modal`: `/pacientes/<id>`, sus consultas y sus planes solo existen en ese slot, así que
 *  siempre se abren en un modal encima de la lista, también al recargar o al llegar desde otra pantalla (`default.tsx`). */
export default function PatientDirectoryLayout({
  children,
  modal,
}: {
  children: React.ReactNode;
  modal: React.ReactNode;
}) {
  return (
    <>
      {children}
      {modal}
    </>
  );
}
