import { describe, expect, it } from "vitest";
import { maskSubject, parseArgs, USAGE } from "./tenant-access";

const fails = (argv: string[], message: string) => expect(() => parseArgs(argv)).toThrow(message);

describe("parseArgs", () => {
  it("help", () => expect(parseArgs(["--help"])).toEqual({ name: "help" }));

  it("pending sin opciones", () => expect(parseArgs(["pending"])).toEqual({ name: "pending" }));

  it("members con tenant", () =>
    expect(parseArgs(["members", "--tenant", "legacy-tenant"])).toEqual({ name: "members", tenantId: "legacy-tenant" }));

  it("grant canonicaliza el email y es dry-run por defecto", () =>
    expect(parseArgs(["grant", "--email", " Daiana@Example.TEST ", "--tenant", "legacy-tenant", "--role", "OWNER"]))
      .toEqual({ name: "grant", email: "daiana@example.test", tenantId: "legacy-tenant", role: "OWNER", apply: false }));

  it("grant con --apply en cualquier posición", () =>
    expect(parseArgs(["grant", "--apply", "--role", "STAFF", "--tenant", "t1", "--email", "a@b.test"]))
      .toEqual({ name: "grant", email: "a@b.test", tenantId: "t1", role: "STAFF", apply: true }));

  it("revoke y forget-pending", () => {
    expect(parseArgs(["revoke", "--email", "a@b.test", "--tenant", "t1", "--apply"]))
      .toEqual({ name: "revoke", email: "a@b.test", tenantId: "t1", apply: true });
    expect(parseArgs(["forget-pending", "--email", "a@b.test"]))
      .toEqual({ name: "forget-pending", email: "a@b.test", apply: false });
  });

  it.each([
    [[]],
    [["desconocido"]],
    [["pending", "--apply"]],
    [["members"]],
    [["members", "--tenant"]],
    [["members", "--tenant", "--apply"]],
    [["members", "--tenant", "a", "--tenant", "b"]],
    [["grant", "--email", "a@b.test", "--tenant", "t1"]],
    [["grant", "--email", "a@b.test", "--tenant", "t1", "--role", "OWNER", "--apply", "--apply"]],
    [["grant", "--email", "a@b.test", "--tenant", "t1", "--role", "OWNER", "--extra", "x"]],
    [["forget-pending", "--email", "a@b.test", "--tenant", "t1"]],
    [["--help", "pending"]],
  ])("rechaza con el uso: %j", (argv) => fails(argv, USAGE));

  it.each(["no-arroba", "a@b", "a b@c.test", "a@b.test\n"])("rechaza email inválido %j", (email) =>
    fails(["forget-pending", "--email", email.replace("\n", "\nx")], "Invalid email."));

  it.each(["con espacio", "a.b", "x".repeat(65), ""])("rechaza tenant inválido %j", (tenant) =>
    fails(["members", "--tenant", tenant], "Invalid tenant id."));

  it.each(["owner", "ADMIN", ""])("rechaza rol inválido %j", (role) =>
    fails(["grant", "--email", "a@b.test", "--tenant", "t1", "--role", role], "Invalid role."));
});

describe("parseArgs · soporte de plataforma (025d)", () => {
  const sg = ["support-grant", "--email", "Op@Arzium.TEST", "--tenant", "legacy-tenant", "--mode", "read-only", "--reason", "  revisar turnos  "];

  it("operator-grant y operator-revoke", () => {
    expect(parseArgs(["operator-grant", "--email", "op@arzium.test", "--apply"]))
      .toEqual({ name: "operator-grant", email: "op@arzium.test", apply: true });
    expect(parseArgs(["operator-revoke", "--email", "op@arzium.test"]))
      .toEqual({ name: "operator-revoke", email: "op@arzium.test", apply: false });
  });

  it("support-grant sin --hours → 24 h, motivo recortado, modo mapeado", () =>
    expect(parseArgs(sg)).toEqual({
      name: "support-grant", email: "op@arzium.test", tenantId: "legacy-tenant", mode: "READ_ONLY",
      reason: "revisar turnos", hours: 24, apply: false,
    }));

  it("support-grant con --hours y read-write", () =>
    expect(parseArgs(["support-grant", "--hours", "168", "--mode", "read-write", "--reason", "abc", "--tenant", "t1", "--email", "a@b.test", "--apply"]))
      .toEqual({ name: "support-grant", email: "a@b.test", tenantId: "t1", mode: "READ_WRITE", reason: "abc", hours: 168, apply: true }));

  it.each(["0", "169", "1.5", "-1", "abc", "24h", "0024"])("--hours %j → Invalid hours.", (hours) =>
    fails([...sg, "--hours", hours], "Invalid hours."));

  it.each(["READ_ONLY", "readonly", "admin", ""])("--mode %j → Invalid mode.", (mode) =>
    fails(["support-grant", "--email", "a@b.test", "--tenant", "t1", "--mode", mode, "--reason", "abc"], "Invalid mode."));

  it.each(["", "  ", "ab", "con\nsalto", "x".repeat(201)])("--reason %j → Invalid reason.", (reason) =>
    fails(["support-grant", "--email", "a@b.test", "--tenant", "t1", "--mode", "read-only", "--reason", reason], "Invalid reason."));

  it("support-revoke, support-list y audit", () => {
    expect(parseArgs(["support-revoke", "--grant", "cm3abc123", "--apply"]))
      .toEqual({ name: "support-revoke", grantId: "cm3abc123", apply: true });
    expect(parseArgs(["support-list"])).toEqual({ name: "support-list", tenantId: null });
    expect(parseArgs(["support-list", "--tenant", "t1"])).toEqual({ name: "support-list", tenantId: "t1" });
    expect(parseArgs(["audit", "--tenant", "t1"])).toEqual({ name: "audit", tenantId: "t1", sinceHours: 24 });
    expect(parseArgs(["audit", "--tenant", "t1", "--since", "6h"])).toEqual({ name: "audit", tenantId: "t1", sinceHours: 6 });
    expect(parseArgs(["audit", "--tenant", "t1", "--since", "90d"])).toEqual({ name: "audit", tenantId: "t1", sinceHours: 2160 });
  });

  it.each(["91d", "0h", "2161h", "1w", "d", "-1d"])("--since %j → Invalid since.", (since) =>
    fails(["audit", "--tenant", "t1", "--since", since], "Invalid since."));

  it("--grant inválido", () => fails(["support-revoke", "--grant", "a b"], "Invalid grant id."));

  it.each([
    [["support-grant", "--email", "a@b.test", "--tenant", "t1", "--mode", "read-only"]],
    [[...sg, "--hours", "2", "--hours", "3"]],
    [[...sg, "--mode", "read-write"]],
    [["support-list", "--apply"]],
    [["audit", "--tenant", "t1", "--apply"]],
    [["audit", "--since", "1h"]],
    [["support-revoke"]],
    [["operator-grant", "--email", "a@b.test", "--tenant", "t1"]],
    [["members", "--tenant", "t1", "--hours", "2"]],
  ])("rechaza con el uso: %j", (argv) => fails(argv, USAGE));
});

describe("maskSubject", () => {
  it("muestra solo los últimos 4", () => expect(maskSubject("108234567890123451234")).toBe("…1234"));
  it("un sub corto no se muestra", () => expect(maskSubject("12345678")).toBe("…"));
  it("sin sub", () => expect(maskSubject(null)).toBe("-"));
});
