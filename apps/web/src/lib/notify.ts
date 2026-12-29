import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

// Se usa desde componentes cliente. El <Toaster /> está montado en los layouts del panel y del portal.

export const notify = {
  /** `action` (opcional): botón en el toast, p. ej. "Abrir" la consulta restaurada (HU-017c-3). */
  saved: (message?: string, options?: { action?: { label: string; onClick: () => void } }) => {
    const action = options?.action;
    toast.success(message ?? "Cambios guardados", action ? { action: { label: action.label, onClick: action.onClick } } : undefined);
  },
  error: (message?: string) => {
    toast.error(message ?? "No se pudo guardar. Probá de nuevo.");
  },
  info: (message: string) => {
    toast(message);
  },
  /** HU-017b-3 (R6): cierra el toast con ese id, si sigue en pantalla. */
  dismiss: (id: string) => {
    toast.dismiss(id);
  },
  /** Algo que no se guardó y ya no está en la pantalla: queda hasta que se lo recupera o se lo descarta. */
  unsaved: ({ id, text, why, action, discard }: { id: string; text: string; why: string; action: { label: string; run: () => void }; discard: () => void }) => {
    toast.error(text, {
      id,
      description: why,
      duration: Infinity,
      dismissible: false,
      action: { label: action.label, onClick: action.run },
      cancel: { label: "Descartar", onClick: discard },
    });
  },
  /**
   * HU-018b (SDD 7.9): toast con "Deshacer" (8 s). El botón de acción lleva 44 px de alto
   * (objetivo de toque); su color sale de `toastClassNames.actionButton`.
   *
   * HU-017c-3 (D12a): `onExpire` (opcional) corre cuando el toast se va sin "Deshacer": vence el
   * plazo (`onAutoClose`) o se cierra (`onDismiss`). El clic en "Deshacer" no dispara ninguno de los
   * dos en sonner 2. Con el mouse encima el plazo se pausa.
   */
  undo: (message: string, onUndo: () => void | Promise<void>, options?: { onExpire?: () => void; id?: string }) => {
    const onExpire = options?.onExpire;
    toast(message, {
      // HU-017b-3 (R6, opcional): con el mismo `id`, el toast nuevo reemplaza al anterior (uno vivo por cosa).
      ...(options?.id ? { id: options.id } : {}),
      duration: 8000,
      action: { label: "Deshacer", onClick: () => void onUndo() },
      classNames: { actionButton: "!h-11 !px-4 !text-callout !font-semibold" },
      ...(onExpire ? { onAutoClose: () => onExpire(), onDismiss: () => onExpire() } : {}),
    });
  },
};

/**
 * Encaja con el patrón `useActionState` + `{ ok, error }`: al cambiar la identidad de `state`,
 * si `ok` → toast de guardado; si `reauth` (HU-025) → toast de error y /inicio; si `error` y
 * `errorAsToast` → toast de error (por defecto el error va inline con <FormError />).
 */
export function useActionToast(
  state: { ok: boolean; error?: string; reauth?: boolean },
  options?: { success?: string; errorAsToast?: boolean },
): void {
  const success = options?.success;
  const errorAsToast = options?.errorAsToast ?? false;
  const router = useRouter();
  useEffect(() => {
    if (state.ok) notify.saved(success);
    else if (state.reauth) {
      // HU-025 (9.4): sin contexto de consultorio (membresía revocada): error genérico y a /inicio.
      notify.error(state.error);
      router.replace("/inicio");
    } else if (state.error && errorAsToast) notify.error(state.error);
    // Solo la identidad de `state`: cada action devuelve un objeto nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
}
