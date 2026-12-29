import { SettingsModal } from "../../ajustes/settings-modal";

/** `/ajustes` y `/ajustes/whatsapp` solo existen en este slot: siempre se abren en un modal encima de la pantalla en la
 *  que se estaba. El diálogo vive en el layout, así sigue montado al pasar de una a otra. */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <SettingsModal>{children}</SettingsModal>;
}
