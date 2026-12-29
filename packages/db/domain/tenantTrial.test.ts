// HU-036 (SDD §4.3): quién ya usó una prueba, cómo empieza la de Numa y quién abre el panel sin suscripción.
// prisma es un doble en memoria; la transacción, los locks y los índices reales se prueban en
// scripts/tenant-onboarding.integration.ts.
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const { db, prisma } = vi.hoisted(() => {
  const db = { trials: [] as Row[], subs: [] as Row[], tenants: [] as Row[] };
  /** Lo que usa el dominio: igualdad, { not: null }, OR y un filtro undefined, que no filtra. */
  const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([key, value]) => {
    if (value === undefined) return true;
    if (key === "OR") return (value as Row[]).some((option) => matches(row, option));
    if (value !== null && typeof value === "object") return row[key] !== null; // { not: null }
    return row[key] === value;
  });
  const find = (rows: () => Row[]) => vi.fn(async ({ where }: { where: Row }) => rows().find((row) => matches(row, where)) ?? null);
  const prisma = {
    tenantTrial: {
      findFirst: find(() => db.trials),
      findUnique: find(() => db.trials),
      create: vi.fn(async ({ data }: { data: Row }) => {
        db.trials.push(data);
        return data;
      }),
    },
    tenantSubscription: { findFirst: find(() => db.subs) },
    tenant: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => {
        const tenant = db.tenants.find((row) => row.id === where.id);
        return tenant ? { ...tenant, trial: db.trials.find((trial) => trial.tenantId === tenant.id) ?? null } : null;
      }),
    },
  };
  return { db, prisma };
});
vi.mock("../index", () => ({ prisma }));

import { hasOwnPanelAccess, hasUsedTrial, startTenantTrial } from "./tenantTrial";

const now = new Date("2027-01-05T18:40:00.000Z");
const endsAt = new Date("2027-02-04T18:40:00.000Z");
const tx = prisma as unknown as Parameters<typeof startTenantTrial>[0];
const ANA = { userId: "ana", tenantId: "clinic-a" };
const trial = (over: Row = {}): Row => ({ tenantId: "clinic-a", usedByUserId: "ana", startedAt: now, endsAt, ...over });
/** Suscripción con prueba de Mercado Pago que Ana ya autorizó en otro consultorio. */
const mpTrial = (over: Row = {}): Row => ({
  id: "sub", tenantId: "clinic-b", startedByUserId: "ana", mode: "LIVE", trialGranted: true, authorizedAt: now, firstChargeNotBefore: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(db, { trials: [], subs: [], tenants: [] });
});

describe("hasUsedTrial (D9)", () => {
  it.each([
    ["la prueba de Numa de la persona, en otro consultorio", true, { trials: [trial({ tenantId: "clinic-b" })] }],
    ["la prueba de Numa del consultorio, con otra titular", true, { trials: [trial({ usedByUserId: "eva" })] }],
    ["una prueba de Mercado Pago autorizada por la persona", true, { subs: [mpTrial()] }],
    ["una prueba de Mercado Pago autorizada en el consultorio", true, { subs: [mpTrial({ tenantId: "clinic-a", startedByUserId: "eva" })] }],
    ["un checkout con prueba sin autorizar", false, { subs: [mpTrial({ authorizedAt: null })] }],
    ["una suscripción autorizada sin prueba", false, { subs: [mpTrial({ trialGranted: false })] }],
    ["una suscripción que solo corrió el primer cobro (N10)", false, { subs: [mpTrial({ firstChargeNotBefore: now })] }],
    ["las pruebas de otra persona en otro consultorio", false, {
      trials: [trial({ tenantId: "clinic-b", usedByUserId: "eva" })], subs: [mpTrial({ startedByUserId: "eva" })],
    }],
  ] satisfies [string, boolean, Partial<typeof db>][])("%s → %s", async (_name, used, rows) => {
    Object.assign(db, rows);
    expect(await hasUsedTrial(prisma as never, ANA)).toBe(used);
  });

  it("sin consultorio mira solo a la persona", async () => {
    db.trials = [trial({ usedByUserId: "eva" })];
    db.subs = [mpTrial({ startedByUserId: "eva" })];
    expect(await hasUsedTrial(prisma as never, { userId: "ana" })).toBe(false);
    expect(await hasUsedTrial(prisma as never, { userId: "eva" })).toBe(true);
  });

  it("sin modo cuenta las suscripciones de los dos; con modo, solo las de ese", async () => {
    db.subs = [mpTrial({ mode: "SANDBOX" })];
    expect(await hasUsedTrial(prisma as never, ANA)).toBe(true);
    expect(await hasUsedTrial(prisma as never, { ...ANA, mode: "SANDBOX" })).toBe(true);
    expect(await hasUsedTrial(prisma as never, { ...ANA, mode: "LIVE" })).toBe(false);
  });
});

describe("startTenantTrial", () => {
  it("la primera de la titular: 30 × 24 horas exactas, a su nombre", async () => {
    await startTenantTrial(tx, { ...ANA, now });
    expect(db.trials).toEqual([{ tenantId: "clinic-a", usedByUserId: "ana", startedAt: now, endsAt }]);
  });

  it.each([
    ["Numa", { trials: [trial({ tenantId: "clinic-b" })] }],
    ["Mercado Pago", { subs: [mpTrial()] }],
    ["Mercado Pago con otra persona, en el mismo consultorio,", { subs: [mpTrial({ tenantId: "clinic-a", startedByUserId: "eva" })] }],
  ])("ya usó la de %s → queda como una prueba vencida, sin titular (N2)", async (_name, rows) => {
    Object.assign(db, rows);
    await startTenantTrial(tx, { ...ANA, now });
    expect(db.trials.filter((row) => row.tenantId === "clinic-a")).toEqual([
      { tenantId: "clinic-a", usedByUserId: null, startedAt: now, endsAt: now },
    ]);
  });

  it("repetirla para el mismo consultorio no cambia nada", async () => {
    await startTenantTrial(tx, { ...ANA, now });
    await startTenantTrial(tx, { ...ANA, now: endsAt });
    expect(db.trials).toEqual([trial()]);
  });
});

describe("hasOwnPanelAccess", () => {
  it.each([
    ["exento", { billingExemptAt: now }, [], true],
    ["con la prueba vigente o vencida", { billingExemptAt: null }, [trial()], true],
    ["sin exención ni prueba", { billingExemptAt: null }, [trial({ tenantId: "clinic-b" })], false],
  ] satisfies [string, Row, Row[], boolean][])("%s", async (_name, tenant, trials, expected) => {
    db.tenants = [{ id: "clinic-a", ...tenant }];
    db.trials = trials;
    expect(await hasOwnPanelAccess("clinic-a")).toBe(expected);
  });

  it("consultorio inexistente → false; si falla la lectura, el error se propaga", async () => {
    expect(await hasOwnPanelAccess("clinic-x")).toBe(false);
    prisma.tenant.findUnique.mockRejectedValueOnce(new Error("db down"));
    await expect(hasOwnPanelAccess("clinic-a")).rejects.toThrow("db down");
  });
});
