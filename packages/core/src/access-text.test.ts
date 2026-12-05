import { describe, expect, it } from "vitest";
import { ACCESS_TEXT, SUPPORT_TEXT, formatSupportUntil, noAccessCopy } from "./access-text";
import type { AccessDenial } from "./tenant-access";

describe("noAccessCopy", () => {
  it("identidad pendiente → sin acceso + pedido registrado", () => {
    expect(noAccessCopy("no_membership")).toEqual({
      title: "Tu cuenta no tiene acceso a ningún consultorio.",
      body: "Si trabajás en un consultorio que usa Numa, pedile a la responsable que te dé acceso.",
      pendingNote: "Ya registramos tu pedido; vas a poder entrar cuando te den acceso.",
    });
  });

  it.each<AccessDenial>(["unlinked", "tenant_not_enabled"])(
    "%s → mismo aviso, sin la nota de pedido registrado",
    (reason) => {
      expect(noAccessCopy(reason)).toEqual({
        title: ACCESS_TEXT.noAccessTitle,
        body: ACCESS_TEXT.noAccessBody,
        pendingNote: null,
      });
    },
  );

  it.each<AccessDenial>(["support_no_grant", "support_multiple_grants"])("%s → aviso de soporte, sin nota (025d)", (reason) => {
    expect(noAccessCopy(reason)).toEqual({
      title: "Tu cuenta de soporte no tiene un acceso vigente.",
      body: "Pedí un permiso de soporte para el consultorio que tenés que revisar.",
      pendingNote: null,
    });
  });

  it("más de una membresía (D7) → aviso propio, sin nota", () => {
    expect(noAccessCopy("multiple_memberships")).toEqual({
      title: "Tu cuenta tiene acceso a más de un consultorio.",
      body: "Por ahora Numa no permite elegir. Escribinos a soporte para resolverlo.",
      pendingNote: null,
    });
  });

  it("ningún texto menciona la lista de acceso ni otro consultorio", () => {
    const all = JSON.stringify(ACCESS_TEXT);
    expect(all).not.toMatch(/lista de acceso|autorizada/i);
  });
});

describe("SUPPORT_TEXT (025d)", () => {
  it("franja con y sin nombre", () => {
    expect(SUPPORT_TEXT.bannerTitle("Daiana Ponce")).toBe(
      "Estás viendo el consultorio Daiana Ponce como soporte de Arzium. Cada acción queda registrada.",
    );
    expect(SUPPORT_TEXT.bannerTitleNoName).toBe(
      "Estás viendo este consultorio como soporte de Arzium. Cada acción queda registrada.",
    );
    expect(SUPPORT_TEXT.bannerReadOnly("01/12 09:00")).toBe("Solo lectura · vence el 01/12 09:00");
    expect(SUPPORT_TEXT.bannerReadWrite("01/12 09:00")).toBe("Con permiso para editar · vence el 01/12 09:00");
  });
  it("filas de Equipo", () => {
    expect(SUPPORT_TEXT.teamRowReadOnly("01/12 09:00")).toBe("Acceso de solo lectura hasta el 01/12 09:00");
    expect(SUPPORT_TEXT.teamRowReadWrite("01/12 09:00")).toBe("Acceso con permiso para editar hasta el 01/12 09:00");
  });
});

describe("formatSupportUntil", () => {
  it("dd/MM HH:mm en America/Argentina/Buenos_Aires (UTC-3)", () => {
    expect(formatSupportUntil(new Date("2026-12-01T12:05:00.000Z"), "America/Argentina/Buenos_Aires")).toBe("01/12 09:05");
  });
  it("24 h: medianoche es 00, no 24", () => {
    expect(formatSupportUntil(new Date("2026-12-02T03:00:00.000Z"), "America/Argentina/Buenos_Aires")).toBe("02/12 00:00");
  });
  it("cambia de día según la zona", () => {
    expect(formatSupportUntil(new Date("2026-12-02T01:30:00.000Z"), "UTC")).toBe("02/12 01:30");
    expect(formatSupportUntil(new Date("2026-12-02T01:30:00.000Z"), "America/Argentina/Buenos_Aires")).toBe("01/12 22:30");
  });
});
