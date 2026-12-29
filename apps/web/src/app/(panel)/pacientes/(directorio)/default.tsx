import PacientesPage from "./page";

export const dynamic = "force-dynamic";

/** La lista, detrás de una ficha, una consulta o un plan que se abrió sin pasar por ella: al recargar, con un link
 *  directo o desde otra pantalla. */
export default function PatientDirectoryDefault() {
  return <PacientesPage searchParams={Promise.resolve({})} />;
}
