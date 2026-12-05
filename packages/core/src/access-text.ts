// HU-025 (9.1 de la SDD): textos de login y de "sin acceso" del panel. No nombran ningún consultorio
// ni dicen si la cuenta existe en otro (HU 4.1).
import type { AccessDenial } from "./tenant-access";

export const ACCESS_TEXT = {
  loginTitle: "Ingresá al panel",
  loginSubtitle: "Entrá con tu cuenta de Google.",
  loginButton: "Entrar con Google",
  loginPending: "Abriendo Google…",
  loginFootnote: "El acceso a cada consultorio lo da su responsable.",
  signedInAs: "Iniciaste sesión como",
  noAccessTitle: "Tu cuenta no tiene acceso a ningún consultorio.",
  noAccessBody: "Si trabajás en un consultorio que usa Numa, pedile a la responsable que te dé acceso.",
  pendingNote: "Ya registramos tu pedido; vas a poder entrar cuando te den acceso.",
  multipleTitle: "Tu cuenta tiene acceso a más de un consultorio.",
  multipleBody: "Por ahora Numa no permite elegir. Escribinos a soporte para resolverlo.",
  useOtherAccount: "Usar otra cuenta",
  useOtherAccountPending: "Abriendo Google…",
  retry: "Reintentar",
  /** 6.1 paso 1: Auth.js vuelve a /inicio?error=… si rechazó el login (p. ej. email no verificado). Genérico. */
  signInFailed: "No pudimos iniciar sesión con esa cuenta de Google. Probá de nuevo o usá otra cuenta.",
  /** 025d: operador de Arzium sin permiso vigente (o con más de uno, defensa). */
  supportNoGrantTitle: "Tu cuenta de soporte no tiene un acceso vigente.",
  supportNoGrantBody: "Pedí un permiso de soporte para el consultorio que tenés que revisar.",
} as const;

/** 025d (9.3, 16.5.2): textos del modo soporte (franja, avisos y Ajustes → Equipo). */
export const SUPPORT_TEXT = {
  bannerTitle: (name: string) => `Estás viendo el consultorio ${name} como soporte de Arzium. Cada acción queda registrada.`,
  bannerTitleNoName: "Estás viendo este consultorio como soporte de Arzium. Cada acción queda registrada.",
  bannerReadOnly: (until: string) => `Solo lectura · vence el ${until}`,
  bannerReadWrite: (until: string) => `Con permiso para editar · vence el ${until}`,
  readOnlyDenied: "En modo soporte de solo lectura no se pueden hacer cambios.",
  blockedDenied: "Esta sección no está disponible en modo soporte.",
  signatureHidden: "La firma no se muestra en modo soporte.",
  teamTitle: "Soporte de Arzium",
  teamRowReadOnly: (until: string) => `Acceso de solo lectura hasta el ${until}`,
  teamRowReadWrite: (until: string) => `Acceso con permiso para editar hasta el ${until}`,
  teamFooter: "Arzium puede entrar a tu consultorio solo con un permiso temporal. Cada acción queda registrada.",
} as const;

/** "dd/MM HH:mm" en la zona del consultorio (Intl es-AR, 24 h). */
export function formatSupportUntil(expiresAt: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("es-AR", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(expiresAt);
  // padStart: el ICU de es-AR devuelve el día sin cero a la izquierda aunque se pida "2-digit".
  const get = (type: Intl.DateTimeFormatPartTypes) => (parts.find((p) => p.type === type)?.value ?? "").padStart(2, "0");
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

export type NoAccessCopy = { title: string; body: string; pendingNote: string | null };

/** Qué ve en /inicio alguien con sesión y sin acceso, según la razón.
 *  - no_membership: identidad pendiente → agrega que el pedido quedó registrado.
 *  - unlinked (conflicto de identidad o JWT viejo), tenant_not_enabled: mismo aviso, sin la nota.
 *  - multiple_memberships (D7): aviso propio.
 *  - support_* (025d): aviso de soporte sin permiso vigente, sin nota ni formulario de alta. */
export function noAccessCopy(reason: AccessDenial): NoAccessCopy {
  switch (reason) {
    case "multiple_memberships":
      return { title: ACCESS_TEXT.multipleTitle, body: ACCESS_TEXT.multipleBody, pendingNote: null };
    case "no_membership":
      return { title: ACCESS_TEXT.noAccessTitle, body: ACCESS_TEXT.noAccessBody, pendingNote: ACCESS_TEXT.pendingNote };
    case "support_no_grant":
    case "support_multiple_grants":
      return { title: ACCESS_TEXT.supportNoGrantTitle, body: ACCESS_TEXT.supportNoGrantBody, pendingNote: null };
    case "unlinked":
    case "tenant_not_enabled":
      return { title: ACCESS_TEXT.noAccessTitle, body: ACCESS_TEXT.noAccessBody, pendingNote: null };
  }
}
