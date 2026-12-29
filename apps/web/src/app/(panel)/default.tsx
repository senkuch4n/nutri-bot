import { SettingsOverHome } from "./ajustes/settings-modal";
import HomePage from "./resumen/page";

export const dynamic = "force-dynamic";

/** El Inicio, detrás de Ajustes cuando se abre sin venir de otra pantalla del panel: al recargar, con un link directo o
 *  al volver de Google o de Mercado Pago. */
export default function PanelDefault() {
  return (
    <>
      <SettingsOverHome />
      <HomePage />
    </>
  );
}
