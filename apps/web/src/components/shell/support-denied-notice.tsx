"use client";

import { useSearchParams } from "next/navigation";
import { SUPPORT_TEXT } from "@nutri-bot/core";
import { Alert } from "@/components/ui";

/** 025d (9.3): el middleware redirige a /?soporte=solo-lectura o /?soporte=bloqueado al rechazar una
 *  navegación en modo soporte; acá se muestra el motivo. Cualquier otro valor no muestra nada. */
export function SupportDeniedNotice() {
  const value = useSearchParams().get("soporte");
  const message =
    value === "solo-lectura" ? SUPPORT_TEXT.readOnlyDenied : value === "bloqueado" ? SUPPORT_TEXT.blockedDenied : null;
  if (!message) return null;
  return (
    <div className="bg-background px-4 pt-2 lg:px-6">
      <Alert tone="warning">
        <p>{message}</p>
      </Alert>
    </div>
  );
}
