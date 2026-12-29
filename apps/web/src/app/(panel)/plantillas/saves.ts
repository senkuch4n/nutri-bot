import { notify } from "@/lib/notify";
import { createSaves } from "./save-tracker";

/** El de la app: uno solo, para que lo que quedó sin guardar en un menú se pueda recuperar desde otra pantalla. */
export const saves = createSaves({ tell: notify.unsaved, hush: notify.dismiss });

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    saves.flush();
    if (saves.dirty()) event.preventDefault();
  });
}
