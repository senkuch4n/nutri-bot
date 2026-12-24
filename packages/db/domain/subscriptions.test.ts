// HU-029b (SDD §B.9.2): suscripción de Arzium. Sin base ni red: prisma es un doble en memoria (con el índice
// parcial "una no terminada por consultorio" y el CHECK del email transitorio) y el gateway de MP es falso.
// El falso createPreapproval IGNORA la idempotency key (cada llamada crea otra, como MP en S4): ningún test
// puede pasar apoyándose en ella.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addBillingPeriod, formatPrice, resolveTenantLicense, tenantSuspendedAt } from "@nutri-bot/core";

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  plans: [] as Row[],
  offers: [] as Row[],
  subs: [] as Row[],
  events: [] as Row[],
  charges: [] as Row[],
  /** billingExemptAt y trial por consultorio; sin entrada, ninguno de los dos. */
  tenants: {} as Record<string, Row>,
  switches: [] as Row[],
  seq: 1,
  /** createdAt de las filas nuevas = el reloj del test (+ seq para desempatar). */
  clockMs: 0,
}));

const mocks = vi.hoisted(() => {
  const OPEN = ["PENDING", "TRIALING", "ACTIVE", "PAST_DUE"];
  const eq = (a: unknown, b: unknown) =>
    a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : a === b;
  const cmp = (a: unknown, b: unknown) => {
    const x = a instanceof Date ? a.getTime() : (a as number);
    const y = b instanceof Date ? b.getTime() : (b as number);
    return x - y;
  };
  function matches(row: Row, where: Row | undefined): boolean {
    if (!where) return true;
    return Object.entries(where).every(([k, v]) => {
      if (k === "OR") return (v as Row[]).some((w) => matches(row, w));
      if (k === "AND") return (v as Row[]).every((w) => matches(row, w));
      // Filtro por relación (charge.subscription): solo el que usa el dominio.
      if (k === "subscription") return matches(db.subs.find((s) => s.id === row.subscriptionId) ?? {}, v as Row);
      const value = row[k];
      if (v === null) return value === null || value === undefined;
      if (v instanceof Date || typeof v !== "object") return eq(value, v);
      return Object.entries(v as Row).every(([op, arg]) => {
        switch (op) {
          case "in": return (arg as unknown[]).includes(value);
          case "not": return arg === null ? value !== null && value !== undefined : !eq(value, arg);
          case "gt": return value !== null && value !== undefined && cmp(value, arg) > 0;
          case "gte": return value !== null && value !== undefined && cmp(value, arg) >= 0;
          case "lt": return value !== null && value !== undefined && cmp(value, arg) < 0;
          case "lte": return value !== null && value !== undefined && cmp(value, arg) <= 0;
          default: throw new Error(`operador no soportado en el doble: ${op}`);
        }
      });
    });
  }
  function sortBy(rows: Row[], orderBy: unknown): Row[] {
    const specs = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []) as Row[];
    return [...rows].sort((a, b) => {
      for (const spec of specs) {
        const [key, dir] = Object.entries(spec)[0]!;
        const sort = typeof dir === "string" ? dir : (dir as Row).sort;
        const nullsFirst = typeof dir === "object" && (dir as Row).nulls === "first";
        const x = a[key] ?? null;
        const y = b[key] ?? null;
        if (x === null && y === null) continue;
        if (x === null) return nullsFirst ? -1 : 1;
        if (y === null) return nullsFirst ? 1 : -1;
        const c = typeof x === "string" ? String(x).localeCompare(String(y)) : cmp(x, y);
        if (c !== 0) return sort === "desc" ? -c : c;
      }
      return 0;
    });
  }
  const project = (row: Row | undefined, args: Row = {}) => {
    if (!row) return null;
    let out: Row = { ...row };
    if (args.include?.plan) out.plan = { name: db.plans.find((p) => p.id === row.planId)?.name };
    if (args.select) out = Object.fromEntries(Object.keys(args.select).map((k) => [k, row[k]]));
    return out;
  };
  const checkConstraints = (row: Row, self: Row = row) => {
    if (row.checkoutPayerEmail != null && !(row.status === "PENDING" && row.authorizedAt == null)) {
      throw new Error('violates check constraint "TenantSubscription_payer_email_transient"');
    }
    if (OPEN.includes(row.status) && db.subs.some((s) => s !== self && s.tenantId === row.tenantId && OPEN.includes(s.status))) {
      throw Object.assign(new Error("Unique constraint failed (TenantSubscription_open_per_tenant_key)"), { code: "P2002" });
    }
  };
  const chargeConstraints = (row: Row, self: Row = row) => {
    const dup = (key: string) => row[key] != null && db.charges.some((c) => c !== self && c[key] === row[key]);
    if (dup("mercadoPagoAuthorizedPaymentId") || dup("mercadoPagoPaymentId")) {
      throw Object.assign(new Error("Unique constraint failed (SubscriptionCharge)"), { code: "P2002" });
    }
    if ((row.periodStart == null) !== (row.periodEnd == null)) throw new Error('violates check constraint "SubscriptionCharge_period_pair"');
    if (row.periodEnd != null && !(row.periodEnd.getTime() > row.periodStart.getTime())) {
      throw new Error('violates check constraint "SubscriptionCharge_period_order"');
    }
    if (row.periodStart != null && row.approvedAt == null) throw new Error('violates check constraint "SubscriptionCharge_period_needs_approval"');
  };
  const subDefaults = () => ({
    offerId: null, status: "PENDING", mercadoPagoPreapprovalId: null, mercadoPagoStatus: null, collectorUserId: null,
    payerUserId: null, checkoutUrl: null, checkoutPayerEmail: null, checkoutCreateLeaseUntil: null, trialLength: null,
    trialUnit: null, billingCycles: null, authorizedAt: null, trialEndsAt: null, nextPaymentDate: null,
    cancelRequestedAt: null, canceledAt: null, cancelOrigin: null, mercadoPagoLastModified: null, lastSyncedAt: null,
    paidUntil: null,
  });
  const prisma: any = {
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async () => []),
    subscriptionPlan: {
      findFirst: vi.fn(async (args: Row) => project(db.plans.find((p) => matches(p, args.where)), args)),
      findMany: vi.fn(async (args: Row) => db.plans.filter((p) => matches(p, args.where)).map((p) => ({ ...p }))),
    },
    subscriptionPlanOffer: {
      findFirst: vi.fn(async (args: Row) => project(db.offers.find((o) => matches(o, args.where)), args)),
      findMany: vi.fn(async (args: Row) => db.offers.filter((o) => matches(o, args.where)).map((o) => ({ ...o }))),
    },
    tenantSubscription: {
      findFirst: vi.fn(async (args: Row) => project(sortBy(db.subs.filter((s) => matches(s, args.where)), args.orderBy)[0], args)),
      findUnique: vi.fn(async (args: Row) => project(db.subs.find((s) => matches(s, args.where)), args)),
      findMany: vi.fn(async (args: Row) =>
        sortBy(db.subs.filter((s) => matches(s, args.where)), args.orderBy).slice(0, args.take ?? Infinity).map((s) => ({ ...s }))),
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = { ...subDefaults(), id: `sub-${db.seq++}`, createdAt: data.createdAt ?? new Date(db.clockMs + db.seq), ...data };
        checkConstraints(row);
        db.subs.push(row);
        return { ...row };
      }),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = db.subs.find((s) => s.id === where.id);
        if (!row) throw new Error("Record to update not found");
        const next = { ...row, ...data };
        checkConstraints(next, row);
        Object.assign(row, data);
        return { ...row };
      }),
    },
    subscriptionCharge: {
      findUnique: vi.fn(async (args: Row) => project(db.charges.find((c) => matches(c, args.where)), args)),
      findMany: vi.fn(async (args: Row) =>
        sortBy(db.charges.filter((c) => matches(c, args.where)), args.orderBy).slice(0, args.take ?? Infinity).map((c) => ({ ...c }))),
      create: vi.fn(async ({ data }: { data: Row }) => {
        const row = {
          mercadoPagoPaymentId: null, mercadoPagoStatus: null, statusDetail: null, retryAttempt: 0, debitDate: null, approvedAt: null,
          periodStart: null, periodEnd: null, refundedAt: null, lastSyncedAt: null, ...data,
          id: `chg-${db.seq++}`, createdAt: new Date(db.clockMs + db.seq),
        };
        chargeConstraints(row);
        db.charges.push(row);
        return { ...row };
      }),
      update: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const row = db.charges.find((c) => c.id === where.id);
        if (!row) throw new Error("Record to update not found");
        chargeConstraints({ ...row, ...data }, row);
        Object.assign(row, data);
        return { ...row };
      }),
    },
    tenant: {
      findUnique: vi.fn(async ({ where }: { where: Row }) => ({ billingExemptAt: null, trial: null, ...db.tenants[where.id] })),
    },
    subscriptionBillingSwitch: {
      findUnique: vi.fn(async (args: Row) => project(db.switches.find((s) => matches(s, args.where)), args)),
      createMany: vi.fn(async ({ data, skipDuplicates }: { data: Row[]; skipDuplicates?: boolean }) => {
        const rows = data.filter((row) => !db.switches.some((s) => s.mode === row.mode));
        if (!skipDuplicates && rows.length < data.length) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        db.switches.push(...rows.map((row) => ({ ...row })));
        return { count: rows.length };
      }),
      updateMany: vi.fn(async ({ where, data }: { where: Row; data: Row }) => {
        const rows = db.switches.filter((s) => matches(s, where));
        for (const row of rows) Object.assign(row, data);
        return { count: rows.length };
      }),
    },
    subscriptionEvent: {
      create: vi.fn(async ({ data }: { data: Row }) => {
        db.events.push({ ...data });
        return data;
      }),
    },
  };
  return { prisma };
});

vi.mock("../index", () => ({ prisma: mocks.prisma, Prisma: {} }));

import {
  CHECKOUT_CREATE_LEASE_MS,
  cancelTenantSubscription,
  getTenantAccess,
  getTenantSubscriptionGate,
  getTenantSubscriptionView,
  handleSubscriptionWebhook,
  hasVerifiedSubscriptionAuthorization,
  hasVerifiedTenantEnrollment,
  readTenantLicenseFacts,
  reconcileOpenSubscriptions,
  refreshTenantSubscription,
  resumePendingCheckout,
  reconcileSubscriptionRefunds,
  startTenantSubscription,
  syncAuthorizedPayment,
  syncSubscriptionBillingSwitch,
  syncSubscriptionByPreapprovalId,
  syncSubscriptionPayment,
} from "./subscriptions";
import type { ArziumMercadoPagoGateway } from "./subscriptionsGateway";

const COLLECTOR = "424242";
const ENV = {
  ARZIUM_SUBSCRIPTIONS_ENABLED: "true",
  ARZIUM_MERCADOPAGO_MODE: "sandbox",
  ARZIUM_MERCADOPAGO_ACCESS_TOKEN: "TEST-arzium-token",
  ARZIUM_MERCADOPAGO_USER_ID: COLLECTOR,
  ARZIUM_MERCADOPAGO_WEBHOOK_SECRET: "whsec",
  AUTH_URL: "https://numa.example.test",
  NODE_ENV: "test",
};
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const A = { tenantId: "tenant-a" };
const B = { tenantId: "tenant-b" };
const OWNER_A = { userId: "owner-a" };
const OWNER_B = { userId: "owner-b" };
const EMAIL = "ana.mp@example.test";

let clock: Date;
const now = () => new Date(clock);
const advance = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
  db.clockMs = clock.getTime();
};

/** MP falso: preapproval en memoria, la idempotency key no deduplica (S4). */
function fakeMercadoPago() {
  const store = new Map<string, Row>();
  const invoices = new Map<string, Row>();
  const payments = new Map<string, Row>();
  let n = 1;
  const touch = (p: Row) => {
    p.last_modified = new Date(clock.getTime() + n++).toISOString();
  };
  const g = {
    store,
    createPreapproval: vi.fn(async (body: Row, _key: string) => {
      const id = `pre-${n++}`;
      const trial = body.auto_recurring.free_trial;
      const trialMs = trial ? (trial.frequency_type === "days" ? trial.frequency : trial.frequency * 30) * DAY : 0;
      const p: Row = {
        id,
        status: "pending",
        collector_id: Number(COLLECTOR),
        payer_email: body.payer_email,
        external_reference: body.external_reference,
        init_point: `https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=${id}`,
        date_created: clock.toISOString(),
        next_payment_date: new Date(clock.getTime() + trialMs).toISOString(),
        auto_recurring: {
          ...body.auto_recurring,
          start_date: clock.toISOString(),
          ...(trial ? { free_trial: { ...trial, first_invoice_offset: trial.frequency } } : {}),
        },
      };
      touch(p);
      store.set(id, p);
      return structuredClone(p);
    }),
    getPreapproval: vi.fn(async (id: string) => {
      const p = store.get(id);
      if (!p) throw Object.assign(new Error("not found"), { status: 404 });
      return structuredClone(p);
    }),
    cancelPreapproval: vi.fn(async (id: string) => {
      const p = store.get(id);
      if (!p) throw Object.assign(new Error("not found"), { status: 404 });
      p.status = "cancelled";
      touch(p);
      return structuredClone(p);
    }),
    searchPreapprovalsByReference: vi.fn(async (ref: string) =>
      [...store.values()].filter((p) => p.external_reference === ref).map((p) => structuredClone(p))),
    invoices,
    payments,
    getAuthorizedPayment: vi.fn(async (id: string) => {
      const i = invoices.get(id);
      if (!i) throw Object.assign(new Error("not found"), { status: 404 });
      return structuredClone(i);
    }),
    searchAuthorizedPayments: vi.fn(async (pre: string) =>
      [...invoices.values()].filter((i) => i.preapproval_id === pre).map((i) => structuredClone(i))),
    getPayment: vi.fn(async (id: string) => {
      const p = payments.get(id);
      if (!p) throw Object.assign(new Error("not found"), { status: 404 });
      return structuredClone(p);
    }),
    /** Solo para el test: lo que haría la persona en el checkout. */
    authorize(id: string) {
      const p = store.get(id)!;
      p.status = "authorized";
      p.payer_id = 987654321;
      touch(p);
    },
    /** Una preapproval que "existe en MP" sin pasar por createPreapproval (p. ej. tras un POST ambiguo). */
    seed(p: Row) {
      const full = {
        status: "pending",
        collector_id: Number(COLLECTOR),
        date_created: clock.toISOString(),
        init_point: `https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=${p.id}`,
        next_payment_date: new Date(clock.getTime() + 7 * DAY).toISOString(),
        ...p,
      };
      touch(full);
      store.set(p.id, full);
    },
  };
  return g;
}

let mp: ReturnType<typeof fakeMercadoPago>;
const deps = () => ({ gateway: mp as unknown as ArziumMercadoPagoGateway, env: ENV, now });

const monthly = (over: Row = {}) => ({
  id: "plan-mensual",
  code: "mensual",
  mode: "SANDBOX",
  name: "Plan mensual",
  amount: "60000.00",
  currency: "ARS",
  frequency: 1,
  frequencyUnit: "MONTHS",
  trialLength: 7,
  trialUnit: "DAYS",
  billingCycles: null,
  isPublic: true,
  isDefault: true,
  active: true,
  ...over,
});

const subsOf = (tenantId: string) => db.subs.filter((s) => s.tenantId === tenantId);
const lastEvent = () => db.events.at(-1);

beforeEach(() => {
  vi.clearAllMocks();
  db.charges = [];
  clock = new Date("2027-04-01T12:00:00Z");
  db.clockMs = clock.getTime();
  db.plans = [monthly()];
  db.offers = [];
  db.subs = [];
  db.events = [];
  db.tenants = {};
  db.switches = [{ mode: "SANDBOX", enabledAt: new Date(0) }]; // cobro prendido hace mucho: rige la HU-030
  db.seq = 1;
  mp = fakeMercadoPago();
});

async function startA(over: Row = {}) {
  return startTenantSubscription(A, OWNER_A, { planId: "plan-mensual", payerEmail: EMAIL, ...over }, deps());
}

describe("startTenantSubscription (§B.5.4)", () => {
  it("cobro apagado → not_available sin tocar la base ni el gateway", async () => {
    const r = await startTenantSubscription(A, OWNER_A, { planId: "plan-mensual", payerEmail: EMAIL }, { gateway: mp as never, env: {}, now });
    expect(r).toEqual({ ok: false, error: "not_available" });
    expect(mocks.prisma.subscriptionPlan.findFirst).not.toHaveBeenCalled();
    expect(mp.createPreapproval).not.toHaveBeenCalled();
  });

  it("email inválido → invalid_payer_email sin tocar la base ni el gateway", async () => {
    expect(await startA({ payerEmail: "no-es-email" })).toEqual({ ok: false, error: "invalid_payer_email" });
    expect(mocks.prisma.subscriptionPlan.findFirst).not.toHaveBeenCalled();
    expect(mp.searchPreapprovalsByReference).not.toHaveBeenCalled();
  });

  it("plan privado sin oferta → plan_not_offered; con oferta vigente → ok", async () => {
    db.plans = [monthly({ isPublic: false })];
    expect(await startA()).toEqual({ ok: false, error: "plan_not_offered" });
    db.offers = [{ id: "offer-1", tenantId: "tenant-a", planId: "plan-mensual", allowTrial: false, expiresAt: null }];
    expect((await startA()).ok).toBe(true);
  });

  it("plan inactivo, de otro modo o con términos inválidos → plan_not_offered", async () => {
    db.plans = [monthly({ active: false })];
    expect(await startA()).toEqual({ ok: false, error: "plan_not_offered" });
    db.plans = [monthly({ mode: "LIVE" })];
    expect(await startA()).toEqual({ ok: false, error: "plan_not_offered" });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    db.plans = [monthly({ amount: "10.00" })];
    expect(await startA()).toEqual({ ok: false, error: "plan_not_offered" });
    expect(err).toHaveBeenCalledWith("[subscriptions] invalid_plan", { planId: "plan-mensual" });
    err.mockRestore();
  });

  it("primera vez: fila PENDING con términos copiados, búsqueda ANTES del POST, un solo POST con free_trial y el email", async () => {
    const r = await startA({ payerEmail: "  Ana.MP@Example.TEST " });
    expect(r.ok).toBe(true);
    const [row] = subsOf("tenant-a");
    expect(row).toMatchObject({
      status: "PENDING",
      mode: "SANDBOX",
      startedByUserId: "owner-a",
      amount: "60000.00",
      currency: "ARS",
      frequency: 1,
      frequencyUnit: "MONTHS",
      trialLength: 7,
      trialUnit: "DAYS",
      trialGranted: true,
      checkoutPayerEmail: EMAIL,
      checkoutCreateLeaseUntil: null,
      mercadoPagoStatus: "pending",
    });
    expect(row!.externalReference).toMatch(/^sub_[0-9a-f]{32}$/);
    expect(row!.checkoutUrl).toBe((r as { checkoutUrl: string }).checkoutUrl);
    expect(row!.nextPaymentDate).toEqual(new Date(clock.getTime() + 7 * DAY));

    const searchOrder = mp.searchPreapprovalsByReference.mock.invocationCallOrder[0]!;
    const createOrder = mp.createPreapproval.mock.invocationCallOrder[0]!;
    expect(searchOrder).toBeLessThan(createOrder);
    expect(mp.createPreapproval).toHaveBeenCalledTimes(1);
    const [body, key] = mp.createPreapproval.mock.calls[0]!;
    expect(body).toEqual({
      reason: "Plan mensual",
      external_reference: row!.externalReference,
      back_url: "https://numa.example.test/ajustes/suscripcion?mp=volver",
      status: "pending",
      payer_email: EMAIL,
      auto_recurring: {
        frequency: 1,
        frequency_type: "months",
        transaction_amount: 60000,
        currency_id: "ARS",
        free_trial: { frequency: 7, frequency_type: "days" },
      },
    });
    expect(key).toBe(row!.id);
    expect(lastEvent()).toMatchObject({ source: "PANEL", topic: "panel_start", result: "APPLIED" });
  });

  it("ARZIUM_SUBSCRIPTIONS_BACK_URL reemplaza la vuelta", async () => {
    await startTenantSubscription(A, OWNER_A, { planId: "plan-mensual", payerEmail: EMAIL }, {
      ...deps(), env: { ...ENV, ARZIUM_SUBSCRIPTIONS_BACK_URL: "https://tunel.example.test/ajustes/suscripcion?mp=volver" },
    });
    expect(mp.createPreapproval.mock.calls[0]![0].back_url).toBe("https://tunel.example.test/ajustes/suscripcion?mp=volver");
  });

  it("dos veces: la segunda devuelve el mismo checkoutUrl sin otro POST", async () => {
    const first = await startA();
    const second = await startA({ planId: "plan-mensual", payerEmail: "otra@example.test" });
    expect(second).toEqual(first);
    expect(mp.createPreapproval).toHaveBeenCalledTimes(1);
    expect(subsOf("tenant-a")).toHaveLength(1);
  });

  it("con TRIALING → already_subscribed", async () => {
    await startA();
    mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(subsOf("tenant-a")[0]!.status).toBe("TRIALING");
    expect(await startA()).toEqual({ ok: false, error: "already_subscribed" });
  });

  describe("lease de creación (G2)", () => {
    const leasedRow = (until: Date) => ({
      id: "sub-leased", tenantId: "tenant-a", planId: "plan-mensual", startedByUserId: "owner-a", mode: "SANDBOX",
      status: "PENDING", externalReference: "sub_leased", amount: "60000.00", currency: "ARS", frequency: 1,
      frequencyUnit: "MONTHS", trialLength: 7, trialUnit: "DAYS", billingCycles: null, trialGranted: true,
      checkoutPayerEmail: EMAIL, checkoutCreateLeaseUntil: until, checkoutUrl: null, mercadoPagoPreapprovalId: null,
      authorizedAt: null, createdAt: new Date(clock.getTime() - 60_000), offerId: null, lastSyncedAt: null,
      mercadoPagoLastModified: null, cancelRequestedAt: null, cancelOrigin: null, canceledAt: null, nextPaymentDate: null,
      mercadoPagoStatus: null, collectorUserId: null, payerUserId: null, trialEndsAt: null,
    });

    it("lease vigente → checkout_in_progress sin llamar al gateway", async () => {
      db.subs = [leasedRow(new Date(clock.getTime() + 10_000))];
      expect(await startA()).toEqual({ ok: false, error: "checkout_in_progress" });
      expect(mp.searchPreapprovalsByReference).not.toHaveBeenCalled();
      expect(mp.createPreapproval).not.toHaveBeenCalled();
    });

    it("lease vencido → toma el lease, busca y crea una vez", async () => {
      db.subs = [leasedRow(new Date(clock.getTime() - 1))];
      const r = await startA();
      expect(r.ok).toBe(true);
      expect(mp.searchPreapprovalsByReference).toHaveBeenCalledWith("sub_leased");
      expect(mp.createPreapproval).toHaveBeenCalledTimes(1);
      expect(db.subs[0]!.checkoutCreateLeaseUntil).toBeNull();
    });

    it("lease vencido y la búsqueda trae una pending → la adopta sin POST", async () => {
      db.subs = [leasedRow(new Date(clock.getTime() - 1))];
      mp.seed({ id: "pre-x", external_reference: "sub_leased", auto_recurring: {
        frequency: 1, frequency_type: "months", transaction_amount: 60000, currency_id: "ARS",
        free_trial: { frequency: 7, frequency_type: "days", first_invoice_offset: 7 } } });
      const r = await startA();
      expect(r).toEqual({ ok: true, checkoutUrl: "https://www.mercadopago.com.ar/subscriptions/checkout?preapproval_id=pre-x" });
      expect(mp.createPreapproval).not.toHaveBeenCalled();
      expect(db.subs[0]!.mercadoPagoPreapprovalId).toBe("pre-x");
    });

    it("la búsqueda trae solo cancelled → crea", async () => {
      db.subs = [leasedRow(new Date(clock.getTime() - 1))];
      mp.seed({ id: "pre-old", status: "cancelled", external_reference: "sub_leased" });
      await startA();
      expect(mp.createPreapproval).toHaveBeenCalledTimes(1);
    });

    it("dos pending → adopta la más reciente y cancela la otra (duplicate_canceled)", async () => {
      db.subs = [leasedRow(new Date(clock.getTime() - 1))];
      const ar = { frequency: 1, frequency_type: "months", transaction_amount: 60000, currency_id: "ARS",
        free_trial: { frequency: 7, frequency_type: "days", first_invoice_offset: 7 } };
      mp.seed({ id: "pre-older", external_reference: "sub_leased", date_created: "2027-04-01T11:00:00Z", auto_recurring: ar });
      mp.seed({ id: "pre-newer", external_reference: "sub_leased", date_created: "2027-04-01T11:30:00Z", auto_recurring: ar });
      const r = await startA();
      expect(r).toMatchObject({ ok: true, checkoutUrl: expect.stringContaining("pre-newer") });
      expect(mp.cancelPreapproval).toHaveBeenCalledWith("pre-older");
      expect(mp.store.get("pre-older")!.status).toBe("cancelled");
      expect(db.events).toContainEqual(expect.objectContaining({ resourceId: "pre-older", reason: "duplicate_canceled", result: "APPLIED" }));
      expect(mp.createPreapproval).not.toHaveBeenCalled();
    });

    it("una authorized en la búsqueda → la aplica y already_subscribed", async () => {
      db.subs = [leasedRow(new Date(clock.getTime() - 1))];
      mp.seed({ id: "pre-auth", status: "authorized", external_reference: "sub_leased", auto_recurring: {
        frequency: 1, frequency_type: "months", transaction_amount: 60000, currency_id: "ARS",
        free_trial: { frequency: 7, frequency_type: "days", first_invoice_offset: 7 } } });
      expect(await startA()).toEqual({ ok: false, error: "already_subscribed" });
      expect(db.subs[0]).toMatchObject({ status: "TRIALING", mercadoPagoPreapprovalId: "pre-auth", checkoutPayerEmail: null, checkoutCreateLeaseUntil: null });
      expect(db.subs[0]!.authorizedAt).toEqual(clock);
    });
  });

  it("búsqueda que tira → mp_unavailable y createPreapproval NO se llama", async () => {
    mp.searchPreapprovalsByReference.mockRejectedValueOnce(new Error("timeout"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await startA()).toEqual({ ok: false, error: "mp_unavailable" });
    expect(mp.createPreapproval).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("[subscriptions] mp_error", { op: "search" });
    warn.mockRestore();
  });

  it("POST ambiguo (timeout): una sola llamada, lease conservado; dentro de 45 s checkout_in_progress; después busca y adopta", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    // MP la creó aunque el cliente vio un timeout.
    mp.createPreapproval.mockImplementationOnce(async (body: Row) => {
      mp.seed({ id: "pre-ghost", external_reference: body.external_reference, auto_recurring: {
        ...body.auto_recurring, free_trial: { ...body.auto_recurring.free_trial, first_invoice_offset: 7 } } });
      throw new Error("The operation was aborted due to timeout");
    });
    expect(await startA()).toEqual({ ok: false, error: "mp_unavailable" });
    expect(mp.createPreapproval).toHaveBeenCalledTimes(1);
    const row = subsOf("tenant-a")[0]!;
    expect(row.checkoutCreateLeaseUntil).toEqual(new Date(clock.getTime() + CHECKOUT_CREATE_LEASE_MS));
    expect(warn).toHaveBeenCalledWith("[subscriptions] mp_error", { op: "create" });

    advance(30_000);
    mp.searchPreapprovalsByReference.mockClear();
    expect(await startA()).toEqual({ ok: false, error: "checkout_in_progress" });
    expect(mp.searchPreapprovalsByReference).not.toHaveBeenCalled();

    advance(16_000); // 46 s después del primer intento
    const r = await startA();
    expect(r).toMatchObject({ ok: true, checkoutUrl: expect.stringContaining("pre-ghost") });
    expect(mp.createPreapproval).toHaveBeenCalledTimes(1);
    expect(subsOf("tenant-a")).toHaveLength(1);
    warn.mockRestore();
  });

  it("400 \"User bad request\" → payer_email_rejected; lease y email null; evento REJECTED sin el email", async () => {
    mp.createPreapproval.mockRejectedValueOnce(Object.assign(new Error("User bad request"), { status: 400 }));
    expect(await startA()).toEqual({ ok: false, error: "payer_email_rejected" });
    expect(subsOf("tenant-a")[0]).toMatchObject({ checkoutCreateLeaseUntil: null, checkoutPayerEmail: null, checkoutUrl: null });
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "payer_email_rejected" });
    expect(JSON.stringify(db.events)).not.toContain("@");
  });

  it("400 \"payer_email is required\" → invalid_payer_email", async () => {
    mp.createPreapproval.mockRejectedValueOnce(Object.assign(new Error("payer_email is required"), { status: 400 }));
    expect(await startA()).toEqual({ ok: false, error: "invalid_payer_email" });
    expect(subsOf("tenant-a")[0]!.checkoutPayerEmail).toBeNull();
  });

  it("400 \"Cannot pay an amount…\" → plan_not_offered + console.error invalid_plan", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    mp.createPreapproval.mockRejectedValueOnce(Object.assign(new Error("Cannot pay an amount lower than $ 15.00"), { status: 400 }));
    expect(await startA()).toEqual({ ok: false, error: "plan_not_offered" });
    expect(err).toHaveBeenCalledWith("[subscriptions] invalid_plan", { planId: "plan-mensual" });
    expect(subsOf("tenant-a")[0]!.checkoutCreateLeaseUntil).toBeNull();
    err.mockRestore();
  });

  it("404 → mp_unavailable con lease null", async () => {
    mp.createPreapproval.mockRejectedValueOnce(Object.assign(new Error("x"), { status: 404 }));
    expect(await startA()).toEqual({ ok: false, error: "mp_unavailable" });
    expect(subsOf("tenant-a")[0]!.checkoutCreateLeaseUntil).toBeNull();
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "mp_rejected" });
  });

  it.each([
    ["importe", { transaction_amount: 59999 }, "amount_mismatch"],
    ["referencia", { __ref: "sub_otra" }, "reference_mismatch"],
    ["cobrador", { __collector: 111 }, "collector_mismatch"],
  ])("respuesta de MP con otro %s → REJECTED y mp_unavailable, fila sin checkoutUrl", async (_n, change: Row, reason) => {
    mp.createPreapproval.mockImplementationOnce(async (body: Row) => {
      const p = {
        id: "pre-bad", status: "pending", collector_id: change.__collector ?? Number(COLLECTOR),
        external_reference: change.__ref ?? body.external_reference,
        init_point: "https://www.mercadopago.com.ar/x", auto_recurring: { ...body.auto_recurring, ...change,
          free_trial: { ...body.auto_recurring.free_trial, first_invoice_offset: 7 } },
      };
      delete (p.auto_recurring as Row).__ref;
      delete (p.auto_recurring as Row).__collector;
      return p;
    });
    expect(await startA()).toEqual({ ok: false, error: "mp_unavailable" });
    expect(subsOf("tenant-a")[0]).toMatchObject({ checkoutUrl: null, checkoutCreateLeaseUntil: null, mercadoPagoPreapprovalId: null });
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason });
  });

  describe("re-alta y prueba gratis (D7b + ofertas)", () => {
    async function subscribeAndCancel(t = A, actor = OWNER_A) {
      const r = await startTenantSubscription(t, actor, { planId: "plan-mensual", payerEmail: EMAIL }, deps());
      expect(r.ok).toBe(true);
      const row = db.subs.find((s) => s.tenantId === t.tenantId && s.status === "PENDING")!;
      mp.authorize(row.mercadoPagoPreapprovalId);
      await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
      expect(await cancelTenantSubscription(t, actor, deps())).toEqual({ ok: true });
      advance(60_000);
    }

    it("re-alta después de una CANCELED autorizada → sin prueba", async () => {
      await subscribeAndCancel();
      await startA();
      const open = subsOf("tenant-a").find((s) => s.status === "PENDING")!;
      expect(open.trialGranted).toBe(false);
      expect(mp.createPreapproval.mock.calls.at(-1)![0].auto_recurring.free_trial).toBeUndefined();
    });

    it("con oferta allowTrial → con prueba (una vez)", async () => {
      await subscribeAndCancel();
      db.offers = [{ id: "offer-1", tenantId: "tenant-a", planId: "plan-mensual", allowTrial: true, expiresAt: null }];
      await startA();
      const open = subsOf("tenant-a").find((s) => s.status === "PENDING")!;
      expect(open).toMatchObject({ trialGranted: true, offerId: "offer-1" });
    });

    it("la misma OWNER en otro consultorio → sin prueba", async () => {
      await subscribeAndCancel();
      await startTenantSubscription(B, OWNER_A, { planId: "plan-mensual", payerEmail: EMAIL }, deps());
      expect(subsOf("tenant-b")[0]!.trialGranted).toBe(false);
      // Otra OWNER en B sí tendría prueba.
      db.subs = db.subs.filter((s) => s.tenantId !== "tenant-b");
      await startTenantSubscription(B, OWNER_B, { planId: "plan-mensual", payerEmail: EMAIL }, deps());
      expect(subsOf("tenant-b")[0]!.trialGranted).toBe(true);
    });

    it("un checkout abandonado no consume la prueba", async () => {
      await startA();
      advance(60_000);
      await startA({ restart: true });
      expect(subsOf("tenant-a").find((s) => s.status === "PENDING")!.trialGranted).toBe(true);
    });
  });

  describe("restart (Empezar de nuevo)", () => {
    it("cancela en MP, verifica y abandona (checkoutUrl, email y lease null; authorizedAt null)", async () => {
      await startA();
      const old = subsOf("tenant-a")[0]!;
      const oldPre = old.mercadoPagoPreapprovalId;
      advance(60_000);
      const r = await startA({ restart: true, payerEmail: "nuevo@example.test" });
      expect(r.ok).toBe(true);
      expect(mp.cancelPreapproval).toHaveBeenCalledWith(oldPre);
      expect(old).toMatchObject({
        status: "CANCELED", cancelOrigin: "PANEL", authorizedAt: null, checkoutUrl: null, checkoutPayerEmail: null, checkoutCreateLeaseUntil: null,
      });
      const fresh = subsOf("tenant-a").find((s) => s.status === "PENDING")!;
      expect(fresh.externalReference).not.toBe(old.externalReference);
      expect(fresh.checkoutPayerEmail).toBe("nuevo@example.test");
      expect(db.events).toContainEqual(expect.objectContaining({ topic: "panel_restart", result: "APPLIED", reason: "restart" }));
    });

    it("MP no confirma la cancelación → restart_unconfirmed y nada cambia", async () => {
      await startA();
      const old = { ...subsOf("tenant-a")[0]! };
      mp.cancelPreapproval.mockImplementationOnce(async () => ({}));
      expect(await startA({ restart: true })).toEqual({ ok: false, error: "restart_unconfirmed" });
      expect(subsOf("tenant-a")).toHaveLength(1);
      expect(subsOf("tenant-a")[0]).toMatchObject({ status: "PENDING", checkoutUrl: old.checkoutUrl, checkoutPayerEmail: EMAIL });
      expect(mp.createPreapproval).toHaveBeenCalledTimes(1);
    });

    it("MP dice authorized → aplica y already_subscribed", async () => {
      await startA();
      mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
      expect(await startA({ restart: true })).toEqual({ ok: false, error: "already_subscribed" });
      expect(subsOf("tenant-a")[0]!.status).toBe("TRIALING");
      expect(mp.cancelPreapproval).not.toHaveBeenCalled();
    });

    it("restart con lease vigente → checkout_in_progress", async () => {
      mp.searchPreapprovalsByReference.mockImplementationOnce(async () => {
        throw new Error("down");
      });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      await startA(); // deja la fila con lease vigente (la búsqueda falló)
      expect(await startA({ restart: true })).toEqual({ ok: false, error: "checkout_in_progress" });
      warn.mockRestore();
    });
  });
});

describe("resumePendingCheckout (§B.5.4b, DP1)", () => {
  it("fresca → la URL guardada sin gateway", async () => {
    const { checkoutUrl } = (await startA()) as { checkoutUrl: string };
    vi.clearAllMocks();
    advance(30 * 60 * 1000);
    expect(await resumePendingCheckout(A, OWNER_A, deps())).toEqual({ ok: true, checkoutUrl });
    expect(mp.searchPreapprovalsByReference).not.toHaveBeenCalled();
    expect(mp.getPreapproval).not.toHaveBeenCalled();
  });

  it("con prueba y pérdida > 1 h → cancela la vieja, fila nueva con otra referencia, mismo plan y email; evento stale_checkout", async () => {
    await startA();
    const old = subsOf("tenant-a")[0]!;
    advance(2 * 60 * 60 * 1000);
    const r = await resumePendingCheckout(A, OWNER_A, deps());
    expect(r.ok).toBe(true);
    expect(mp.store.get(old.mercadoPagoPreapprovalId)!.status).toBe("cancelled");
    const fresh = subsOf("tenant-a").find((s) => s.status === "PENDING")!;
    expect(fresh).toMatchObject({ planId: "plan-mensual", checkoutPayerEmail: EMAIL, trialGranted: true });
    expect(fresh.externalReference).not.toBe(old.externalReference);
    expect((r as { checkoutUrl: string }).checkoutUrl).toBe(fresh.checkoutUrl);
    expect(db.events).toContainEqual(expect.objectContaining({ topic: "panel_restart", reason: "stale_checkout" }));
  });

  it("sin prueba y vieja → la URL guardada sin gateway", async () => {
    db.plans = [monthly({ trialLength: null, trialUnit: null })];
    const { checkoutUrl } = (await startA()) as { checkoutUrl: string };
    vi.clearAllMocks();
    advance(3 * DAY);
    expect(await resumePendingCheckout(A, OWNER_A, deps())).toEqual({ ok: true, checkoutUrl });
    expect(mp.getPreapproval).not.toHaveBeenCalled();
  });

  it("cancelación no confirmada → la URL vieja y nada cambia", async () => {
    const { checkoutUrl } = (await startA()) as { checkoutUrl: string };
    advance(2 * 60 * 60 * 1000);
    mp.cancelPreapproval.mockImplementationOnce(async () => ({}));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await resumePendingCheckout(A, OWNER_A, deps())).toEqual({ ok: true, checkoutUrl });
    expect(subsOf("tenant-a")).toHaveLength(1);
    expect(subsOf("tenant-a")[0]!.status).toBe("PENDING");
    expect(warn).toHaveBeenCalledWith("[subscriptions] stale_checkout_kept", { subscriptionId: subsOf("tenant-a")[0]!.id });
    warn.mockRestore();
  });

  it("la vieja está authorized → aplica y already_subscribed", async () => {
    await startA();
    advance(2 * 60 * 60 * 1000);
    mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
    expect(await resumePendingCheckout(A, OWNER_A, deps())).toEqual({ ok: false, error: "already_subscribed" });
    expect(subsOf("tenant-a")[0]!.status).toBe("TRIALING");
  });

  it("sin PENDING → not_found; cobro apagado → not_available", async () => {
    expect(await resumePendingCheckout(A, OWNER_A, deps())).toEqual({ ok: false, error: "not_found" });
    expect(await resumePendingCheckout(A, OWNER_A, { ...deps(), env: {} })).toEqual({ ok: false, error: "not_available" });
  });
});

describe("syncSubscriptionByPreapprovalId (§B.5.5)", () => {
  async function pendingA() {
    await startA();
    return subsOf("tenant-a")[0]!;
  }

  it("authorized + prueba → TRIALING; trialEndsAt = next_payment_date de MP (creación + 7 d, no autorización + 7 d)", async () => {
    const row = await pendingA();
    const created = new Date(clock);
    advance(5 * DAY);
    mp.authorize(row.mercadoPagoPreapprovalId);
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", { requestId: "req-1" }, deps())).toBe("applied");
    expect(row).toMatchObject({
      status: "TRIALING", checkoutUrl: null, checkoutPayerEmail: null, checkoutCreateLeaseUntil: null,
      collectorUserId: COLLECTOR, payerUserId: "987654321", mercadoPagoStatus: "authorized",
    });
    expect(row.authorizedAt).toEqual(clock);
    expect(row.trialEndsAt).toEqual(new Date(created.getTime() + 7 * DAY));
    expect(row.nextPaymentDate).toEqual(new Date(created.getTime() + 7 * DAY));
    expect(lastEvent()).toMatchObject({ source: "WEBHOOK", topic: "preapproval", result: "APPLIED", requestId: "req-1", tenantId: "tenant-a" });
  });

  it("authorized sin prueba → PENDING con authorizedAt y sin email", async () => {
    db.plans = [monthly({ trialLength: null, trialUnit: null })];
    const row = await pendingA();
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(row).toMatchObject({ status: "PENDING", checkoutPayerEmail: null, checkoutUrl: null, trialEndsAt: null });
    expect(row.authorizedAt).toEqual(clock);
  });

  it("trial_mismatch → REJECTED sin cambios", async () => {
    const row = await pendingA();
    mp.authorize(row.mercadoPagoPreapprovalId);
    delete mp.store.get(row.mercadoPagoPreapprovalId)!.auto_recurring.free_trial;
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps())).toBe("rejected");
    expect(row).toMatchObject({ status: "PENDING", authorizedAt: null });
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "trial_mismatch" });
  });

  it.each([
    ["amount_mismatch", (p: Row) => { p.auto_recurring.transaction_amount = 1; }],
    ["currency_mismatch", (p: Row) => { p.auto_recurring.currency_id = "USD"; }],
    ["frequency_mismatch", (p: Row) => { p.auto_recurring.frequency = 3; }],
    ["collector_mismatch", (p: Row) => { p.collector_id = 1; }],
  ])("%s → REJECTED sin cambios", async (reason, mutate) => {
    const row = await pendingA();
    mp.authorize(row.mercadoPagoPreapprovalId);
    mutate(mp.store.get(row.mercadoPagoPreapprovalId)!);
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps())).toBe("rejected");
    expect(row).toMatchObject({ status: "PENDING", authorizedAt: null, checkoutPayerEmail: EMAIL });
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason });
  });

  it("abandonada (CANCELED, authorizedAt null, PANEL) + authorized → cancelPreapproval y REJECTED authorized_after_abandon", async () => {
    const row = await pendingA();
    const pre = row.mercadoPagoPreapprovalId;
    advance(60_000);
    await startA({ restart: true });
    mp.store.get(pre)!.status = "authorized"; // S8 sin verificar: la autorizó igual
    mp.store.get(pre)!.last_modified = new Date(clock.getTime() + 999_999).toISOString();
    mp.cancelPreapproval.mockClear();
    expect(await syncSubscriptionByPreapprovalId(pre, "WEBHOOK", {}, deps())).toBe("rejected");
    expect(mp.cancelPreapproval).toHaveBeenCalledWith(pre);
    expect(row).toMatchObject({ status: "CANCELED", authorizedAt: null });
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "authorized_after_abandon" });
  });

  it("el updated de una pending abandonada (cancelled) → IGNORED/terminated (S6)", async () => {
    const row = await pendingA();
    const pre = row.mercadoPagoPreapprovalId;
    advance(60_000);
    await startA({ restart: true });
    expect(await syncSubscriptionByPreapprovalId(pre, "WEBHOOK", {}, deps())).toBe("ignored");
    expect(lastEvent()).toMatchObject({ result: "IGNORED", reason: "terminated" });
  });

  it("snapshot más viejo → UNCHANGED/stale_snapshot; el mismo dos veces → la segunda UNCHANGED", async () => {
    const row = await pendingA();
    mp.authorize(row.mercadoPagoPreapprovalId);
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps())).toBe("applied");
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "RECONCILIATION", {}, deps())).toBe("unchanged");
    mp.store.get(row.mercadoPagoPreapprovalId)!.last_modified = "2020-01-01T00:00:00Z";
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps())).toBe("unchanged");
    expect(lastEvent()).toMatchObject({ result: "UNCHANGED", reason: "stale_snapshot" });
  });

  it("cancelled con cancelRequestedAt reciente → CANCELED/PANEL; sin él → MERCADO_PAGO", async () => {
    const row = await pendingA();
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    mp.store.get(row.mercadoPagoPreapprovalId)!.status = "cancelled";
    mp.store.get(row.mercadoPagoPreapprovalId)!.last_modified = new Date(clock.getTime() + 10_000_000).toISOString();
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps())).toBe("applied");
    expect(row).toMatchObject({ status: "CANCELED", cancelOrigin: "MERCADO_PAGO" });
    expect(row.canceledAt).toEqual(clock);

    db.subs = [];
    await startTenantSubscription(B, OWNER_B, { planId: "plan-mensual", payerEmail: EMAIL }, deps());
    const b = subsOf("tenant-b")[0]!;
    mp.authorize(b.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(b.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    b.cancelRequestedAt = new Date(clock.getTime() - 60_000);
    mp.store.get(b.mercadoPagoPreapprovalId)!.status = "cancelled";
    mp.store.get(b.mercadoPagoPreapprovalId)!.last_modified = new Date(clock.getTime() + 20_000_000).toISOString();
    await syncSubscriptionByPreapprovalId(b.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(b).toMatchObject({ status: "CANCELED", cancelOrigin: "PANEL" });
  });

  it("CANCELED + authorized (baja real) → IGNORED/terminated", async () => {
    const row = await pendingA();
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    await cancelTenantSubscription(A, OWNER_A, deps());
    mp.store.get(row.mercadoPagoPreapprovalId)!.status = "authorized";
    mp.store.get(row.mercadoPagoPreapprovalId)!.last_modified = new Date(clock.getTime() + 10_000_000).toISOString();
    expect(await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps())).toBe("ignored");
    expect(row.status).toBe("CANCELED");
    expect(lastEvent()).toMatchObject({ result: "IGNORED", reason: "terminated" });
  });

  it("preapproval desconocida → IGNORED sin tenant", async () => {
    mp.seed({ id: "pre-unknown", external_reference: "sub_nadie" });
    expect(await syncSubscriptionByPreapprovalId("pre-unknown", "WEBHOOK", {}, deps())).toBe("ignored");
    expect(lastEvent()).toMatchObject({ result: "IGNORED", reason: "unknown_preapproval", tenantId: null, subscriptionId: null });
  });

  it("duplicado autorizado (misma referencia, otro id) con la guardada autorizada → cancela el entrante", async () => {
    const row = await pendingA();
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    const original = mp.store.get(row.mercadoPagoPreapprovalId)!;
    mp.seed({ ...structuredClone(original), id: "pre-dup", status: "authorized" });
    expect(await syncSubscriptionByPreapprovalId("pre-dup", "WEBHOOK", {}, deps())).toBe("applied");
    expect(mp.cancelPreapproval).toHaveBeenCalledWith("pre-dup");
    expect(row.mercadoPagoPreapprovalId).toBe(original.id);
    expect(lastEvent()).toMatchObject({ result: "APPLIED", reason: "duplicate_canceled" });
  });

  it("duplicado autorizado con la guardada sin autorizar → adopta el entrante y cancela la vieja", async () => {
    const row = await pendingA();
    const oldId = row.mercadoPagoPreapprovalId;
    const original = mp.store.get(oldId)!;
    mp.seed({ ...structuredClone(original), id: "pre-dup", status: "authorized" });
    expect(await syncSubscriptionByPreapprovalId("pre-dup", "WEBHOOK", {}, deps())).toBe("applied");
    expect(row).toMatchObject({ mercadoPagoPreapprovalId: "pre-dup", status: "TRIALING" });
    expect(mp.cancelPreapproval).toHaveBeenCalledWith(oldId);
  });

  it("cobro apagado → ignored sin consultar MP; recurso inválido → REJECTED/invalid_resource", async () => {
    expect(await syncSubscriptionByPreapprovalId("pre-1", "WEBHOOK", {}, { ...deps(), env: {} })).toBe("ignored");
    expect(mp.getPreapproval).not.toHaveBeenCalled();
    mp.getPreapproval.mockResolvedValueOnce({ nada: true });
    expect(await syncSubscriptionByPreapprovalId("pre-1", "WEBHOOK", {}, deps())).toBe("rejected");
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "invalid_resource" });
  });

  it("error del SDK → tira un error genérico (sin el del SDK) y loguea solo el código", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mp.getPreapproval.mockRejectedValueOnce(Object.assign(new Error("Bearer TEST-arzium-token"), { status: 500 }));
    await expect(syncSubscriptionByPreapprovalId("pre-1", "WEBHOOK", {}, deps())).rejects.toThrow("mp_unavailable");
    expect(JSON.stringify(warn.mock.calls)).not.toContain("TEST-arzium-token");
    warn.mockRestore();
  });
});

describe("cancelTenantSubscription (§B.5.6)", () => {
  async function trialingA() {
    await startA();
    const row = subsOf("tenant-a")[0]!;
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    return row;
  }

  it("ok → CANCELED/PANEL con evento panel_cancel", async () => {
    const row = await trialingA();
    expect(await cancelTenantSubscription(A, OWNER_A, deps())).toEqual({ ok: true });
    expect(row).toMatchObject({ status: "CANCELED", cancelOrigin: "PANEL" });
    expect(lastEvent()).toMatchObject({ source: "PANEL", topic: "panel_cancel", result: "APPLIED" });
  });

  it("error del gateway → mp_unavailable y el estado no cambia", async () => {
    const row = await trialingA();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mp.cancelPreapproval.mockRejectedValueOnce(new Error("timeout"));
    expect(await cancelTenantSubscription(A, OWNER_A, deps())).toEqual({ ok: false, error: "mp_unavailable" });
    expect(row.status).toBe("TRIALING");
    warn.mockRestore();
  });

  it("get sin cancelled → cancel_unconfirmed y el estado no cambia", async () => {
    const row = await trialingA();
    mp.cancelPreapproval.mockImplementationOnce(async () => ({}));
    expect(await cancelTenantSubscription(A, OWNER_A, deps())).toEqual({ ok: false, error: "cancel_unconfirmed" });
    expect(row.status).toBe("TRIALING");
  });

  it("PENDING sin autorizar o nada → nothing_to_cancel; cobro apagado → not_available", async () => {
    expect(await cancelTenantSubscription(A, OWNER_A, deps())).toEqual({ ok: false, error: "nothing_to_cancel" });
    await startA();
    expect(await cancelTenantSubscription(A, OWNER_A, deps())).toEqual({ ok: false, error: "nothing_to_cancel" });
    expect(await cancelTenantSubscription(A, OWNER_A, { ...deps(), env: {} })).toEqual({ ok: false, error: "not_available" });
  });

  it("PENDING autorizada (sin prueba, X8) se puede cancelar", async () => {
    db.plans = [monthly({ trialLength: null, trialUnit: null })];
    await startA();
    const row = subsOf("tenant-a")[0]!;
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(await cancelTenantSubscription(A, OWNER_A, deps())).toEqual({ ok: true });
    expect(row.status).toBe("CANCELED");
  });
});

describe("refreshTenantSubscription", () => {
  it("lastSyncedAt hace 1 s → no llama al gateway", async () => {
    await startA();
    vi.clearAllMocks();
    advance(1_000);
    expect(await refreshTenantSubscription(A, deps())).toEqual({ result: "unchanged", status: "PENDING", authorized: false });
    expect(mp.getPreapproval).not.toHaveBeenCalled();
  });

  it("pasados 3 s sincroniza y devuelve el estado nuevo", async () => {
    await startA();
    mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
    advance(4_000);
    expect(await refreshTenantSubscription(A, deps())).toEqual({ result: "applied", status: "TRIALING", authorized: true });
  });

  it("sin suscripción → none", async () => {
    expect(await refreshTenantSubscription(A, deps())).toEqual({ result: "none", status: null, authorized: false });
  });
});

describe("handleSubscriptionWebhook", () => {
  it("subscription_preapproval → sync", async () => {
    await startA();
    const pre = subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId;
    mp.authorize(pre);
    expect(await handleSubscriptionWebhook({ topic: "subscription_preapproval", resourceId: pre, requestId: "r" }, deps())).toBe("processed");
    expect(subsOf("tenant-a")[0]!.status).toBe("TRIALING");
  });

  it.each(["otro", null])("%s → ignored sin llamar al gateway", async (topic) => {
    expect(await handleSubscriptionWebhook({ topic, resourceId: "123", requestId: null }, deps())).toBe("ignored");
    expect(mp.getPreapproval).not.toHaveBeenCalled();
    expect(mp.getPayment).not.toHaveBeenCalled();
    expect(mp.getAuthorizedPayment).not.toHaveBeenCalled();
  });

  it.each(["payment", "subscription_authorized_payment"])("%s con un id que no es numérico → ignored sin llamar al gateway (029c)", async (topic) => {
    expect(await handleSubscriptionWebhook({ topic, resourceId: "abc-1", requestId: null }, deps())).toBe("ignored");
    expect(await handleSubscriptionWebhook({ topic, resourceId: "1".repeat(21), requestId: null }, deps())).toBe("ignored");
    expect(mp.getPayment).not.toHaveBeenCalled();
    expect(mp.getAuthorizedPayment).not.toHaveBeenCalled();
  });

  it("cobro apagado → ignored", async () => {
    expect(await handleSubscriptionWebhook({ topic: "subscription_preapproval", resourceId: "1", requestId: null }, { ...deps(), env: {} })).toBe("ignored");
  });
});

describe("reconcileOpenSubscriptions", () => {
  it("cobro apagado → 0/0/0 sin consultas", async () => {
    expect(await reconcileOpenSubscriptions(undefined, { ...deps(), env: {} })).toEqual({ processed: 0, failed: 0, skipped: 0 });
    expect(mocks.prisma.tenantSubscription.findMany).not.toHaveBeenCalled();
  });

  it("un throw en una suscripción no frena a las otras; onError recibe el id interno", async () => {
    await startA();
    await startTenantSubscription(B, OWNER_B, { planId: "plan-mensual", payerEmail: EMAIL }, deps());
    const [a, b] = [subsOf("tenant-a")[0]!, subsOf("tenant-b")[0]!];
    mp.authorize(b.mercadoPagoPreapprovalId);
    mp.getPreapproval.mockImplementation(async (id: string) => {
      if (id === a.mercadoPagoPreapprovalId) throw new Error("boom");
      return structuredClone(mp.store.get(id)!);
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const onError = vi.fn();
    expect(await reconcileOpenSubscriptions(onError, deps())).toEqual({ processed: 1, failed: 1, skipped: 0 });
    expect(onError).toHaveBeenCalledWith(a.id);
    expect(b.status).toBe("TRIALING");
    warn.mockRestore();
  });

  it("PENDING sin preapprovalId → busca por referencia y adopta, nunca crea; con lease vigente → skipped", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mp.createPreapproval.mockImplementationOnce(async (body: Row) => {
      mp.seed({ id: "pre-ghost", external_reference: body.external_reference, auto_recurring: {
        ...body.auto_recurring, free_trial: { ...body.auto_recurring.free_trial, first_invoice_offset: 7 } } });
      throw new Error("timeout");
    });
    await startA(); // ambiguo: lease vigente, sin preapprovalId
    mp.createPreapproval.mockClear();
    expect(await reconcileOpenSubscriptions(undefined, deps())).toEqual({ processed: 0, failed: 0, skipped: 1 });
    advance(CHECKOUT_CREATE_LEASE_MS + 1_000);
    expect(await reconcileOpenSubscriptions(undefined, deps())).toEqual({ processed: 1, failed: 0, skipped: 0 });
    expect(subsOf("tenant-a")[0]).toMatchObject({ mercadoPagoPreapprovalId: "pre-ghost", checkoutUrl: expect.stringContaining("pre-ghost") });
    expect(mp.createPreapproval).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("deja afuera las PENDING de más de 30 días y las CANCELED", async () => {
    await startA();
    advance(31 * DAY);
    mp.getPreapproval.mockClear();
    expect(await reconcileOpenSubscriptions(undefined, deps())).toEqual({ processed: 0, failed: 0, skipped: 0 });
    expect(mp.getPreapproval).not.toHaveBeenCalled();
  });
});

describe("getTenantSubscriptionView", () => {
  it("cobro apagado → unavailable sin planes", async () => {
    expect(await getTenantSubscriptionView(A, OWNER_A, { ...deps(), env: {} })).toEqual({
      availability: "unavailable", plans: [], trialUsed: false, subscription: null, recentCharges: [], pastDueReasonText: null,
    });
  });

  it("planes ofrecidos: públicos + privados con oferta vigente; default primero y después por importe", async () => {
    db.plans = [
      monthly(),
      monthly({ id: "plan-anual", code: "anual", name: "Plan anual", amount: "600000.00", frequency: 12, isDefault: false, trialLength: null, trialUnit: null }),
      monthly({ id: "plan-promo", code: "promo", name: "Promo", amount: "30000.00", isDefault: false, isPublic: false }),
      monthly({ id: "plan-privado", code: "priv", name: "Privado", amount: "1000.00", isDefault: false, isPublic: false }),
      monthly({ id: "plan-viejo", code: "viejo", name: "Viejo", active: false, isDefault: false }),
      monthly({ id: "plan-live", code: "live", name: "Live", mode: "LIVE", isDefault: false }),
    ];
    db.offers = [
      { id: "o1", tenantId: "tenant-a", planId: "plan-promo", allowTrial: false, expiresAt: null },
      { id: "o2", tenantId: "tenant-a", planId: "plan-privado", allowTrial: false, expiresAt: new Date(clock.getTime() - 1) },
    ];
    const view = await getTenantSubscriptionView(A, OWNER_A, deps());
    expect(view.plans.map((p) => p.planId)).toEqual(["plan-mensual", "plan-promo", "plan-anual"]);
    expect(view.plans[0]).toEqual({
      planId: "plan-mensual", name: "Plan mensual", priceText: "$ 60.000 por mes", trialText: "7 días",
      trialEligible: true, isDefault: true, trialLength: 7, trialUnit: "DAYS",
    });
    expect(view.plans[2]).toMatchObject({ priceText: "$ 600.000 por año", trialText: null, trialEligible: false });
  });

  it("con checkout pendiente: hasCheckout, el email y nunca la URL", async () => {
    await startA();
    const view = await getTenantSubscriptionView(A, OWNER_A, deps());
    expect(view.subscription).toMatchObject({ status: "PENDING", authorized: false, hasCheckout: true, checkoutPayerEmail: EMAIL, planName: "Plan mensual" });
    expect(JSON.stringify(view)).not.toContain("mercadopago.com");
    expect(JSON.stringify(view)).not.toMatch(/pre-\d/);
  });

  it("trialUsed tras una prueba autorizada", async () => {
    await startA();
    mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    const view = await getTenantSubscriptionView(A, OWNER_A, deps());
    expect(view.trialUsed).toBe(true);
    expect(view.subscription).toMatchObject({ status: "TRIALING", checkoutPayerEmail: null, hasCheckout: false });
  });
});

describe("getTenantSubscriptionGate / hasVerifiedSubscriptionAuthorization (anexo HU-026)", () => {
  it("cobro apagado → not_required (sin consultar la base)", async () => {
    expect(await getTenantSubscriptionGate("tenant-a", { env: {} })).toBe("not_required");
    expect(await hasVerifiedSubscriptionAuthorization("tenant-a", { env: {} })).toBe(false);
    expect(mocks.prisma.tenantSubscription.findFirst).not.toHaveBeenCalled();
  });

  it("autorizada verificada contra MP → verified", async () => {
    await startA();
    mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(await getTenantSubscriptionGate("tenant-a", deps())).toBe("verified");
    expect(await hasVerifiedSubscriptionAuthorization("tenant-a", deps())).toBe(true);
  });

  it("sin suscripción, pendiente o cancelada → pending", async () => {
    expect(await getTenantSubscriptionGate("tenant-a", deps())).toBe("pending");
    await startA();
    expect(await getTenantSubscriptionGate("tenant-a", deps())).toBe("pending");
    mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    await cancelTenantSubscription(A, OWNER_A, deps());
    expect(await getTenantSubscriptionGate("tenant-a", deps())).toBe("pending");
  });

  it("un checkout sin autorizar, abierto o abandonado, no suspende al consultorio exento", async () => {
    const notEnrolled = { mode: "full", reason: "not_enrolled" };
    await startA();
    expect(subsOf("tenant-a")).toMatchObject([{ status: "PENDING", authorizedAt: null }]);
    expect(await getTenantAccess("tenant-a", clock)).toEqual(notEnrolled);
    // The provider cancels the abandoned checkout but no replacement is created.
    mp.getPreapproval.mockClear();
    await mp.cancelPreapproval(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(subsOf("tenant-a")).toMatchObject([{ status: "CANCELED", authorizedAt: null }]);
    expect(await getTenantAccess("tenant-a", clock)).toEqual(notEnrolled);
  });

  it("cancelar durante la prueba conserva el acceso hasta su fin, también con un checkout nuevo", async () => {
    await startA();
    const preapprovalId = subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId;
    mp.authorize(preapprovalId);
    await syncSubscriptionByPreapprovalId(preapprovalId, "WEBHOOK", {}, deps());
    const endsAt = subsOf("tenant-a")[0]!.trialEndsAt as Date;
    const trial = { mode: "full", reason: "trial", endsAt };
    expect(await cancelTenantSubscription(A, OWNER_A, deps())).toEqual({ ok: true });
    expect(await getTenantAccess("tenant-a", clock)).toEqual(trial);
    advance(DAY);
    expect(await startA()).toMatchObject({ ok: true });
    expect(subsOf("tenant-a").map((s) => s.status).sort()).toEqual(["CANCELED", "PENDING"]);
    expect(await getTenantAccess("tenant-a", new Date(+endsAt - 1))).toEqual(trial);
    expect(await getTenantAccess("tenant-a", endsAt)).toEqual({ mode: "read_only", reason: "suspended" });
  });

  it("un checkout nuevo no levanta la suspensión de un consultorio ya incorporado", async () => {
    await startA();
    const preapprovalId = subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId;
    mp.authorize(preapprovalId);
    await syncSubscriptionByPreapprovalId(preapprovalId, "WEBHOOK", {}, deps());
    advance(8 * DAY);
    const suspended = { mode: "read_only", reason: "suspended" };
    expect(await getTenantAccess("tenant-a", clock)).toEqual(suspended);
    await cancelTenantSubscription(A, OWNER_A, deps());
    expect(await startA()).toMatchObject({ ok: true });
    expect(subsOf("tenant-a").map((s) => s.status).sort()).toEqual(["CANCELED", "PENDING"]);
    expect(await getTenantAccess("tenant-a", clock)).toEqual(suspended);
  });

  it("conserva el alta verificada tras cancelar, sin contar un checkout ni otro consultorio", async () => {
    await startA();
    const preapprovalId = subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId;
    mp.authorize(preapprovalId);
    await expect(hasVerifiedTenantEnrollment("tenant-a")).resolves.toBe(false);
    await syncSubscriptionByPreapprovalId(preapprovalId, "WEBHOOK", {}, deps());
    await cancelTenantSubscription(A, OWNER_A, deps());
    const before = structuredClone(subsOf("tenant-a"));
    mp.getPreapproval.mockClear();
    expect(await getTenantSubscriptionGate("tenant-a", deps())).toBe("pending");
    await expect(hasVerifiedTenantEnrollment("tenant-a")).resolves.toBe(true);
    await expect(hasVerifiedTenantEnrollment("tenant-b")).resolves.toBe(false);
    expect(subsOf("tenant-a")).toEqual(before);
    expect(mp.getPreapproval).not.toHaveBeenCalled();
  });

  it("la vuelta ?mp=volver no la cambia: sin sync, autorizar en MP no alcanza", async () => {
    await startA();
    mp.authorize(subsOf("tenant-a")[0]!.mercadoPagoPreapprovalId); // la persona autorizó y volvió
    expect(await getTenantSubscriptionGate("tenant-a", deps())).toBe("pending");
    expect(mp.getPreapproval).not.toHaveBeenCalled();
  });

  it("la base falla → tira (HU-026 lo trata como pending)", async () => {
    mocks.prisma.tenantSubscription.findFirst.mockRejectedValueOnce(new Error("db down"));
    await expect(getTenantSubscriptionGate("tenant-a", deps())).rejects.toThrow("db down");
  });
});

describe("privacidad en eventos y logs", () => {
  it("ningún evento lleva el email en un recorrido completo", async () => {
    const spies = (["log", "warn", "error", "info"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    await startA();
    advance(2 * 60 * 60 * 1000);
    await resumePendingCheckout(A, OWNER_A, deps());
    const row = subsOf("tenant-a").find((s) => s.status === "PENDING")!;
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    await cancelTenantSubscription(A, OWNER_A, deps());
    expect(db.events.length).toBeGreaterThan(3);
    expect(JSON.stringify(db.events)).not.toContain("@");
    for (const s of spies) {
      expect(JSON.stringify(s.mock.calls)).not.toContain("@");
      s.mockRestore();
    }
  });
});

// ---------------------------------------------------------------------------
// HU-029c: cobros y período pagado
// ---------------------------------------------------------------------------

describe("cobros (HU-029c)", () => {
  const PAY = (id: string) => `9${id}`;
  /** Una suscripción de A autorizada con prueba (TRIALING); trialEndsAt = creación + 7 d. */
  async function trialingA() {
    await startA();
    const row = subsOf("tenant-a")[0]!;
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(row.status).toBe("TRIALING");
    return row;
  }
  /** authorized_payment de MP (forma de S10) con su pago. */
  function invoice(row: Row, id: string, over: Row = {}, payment: Row | null | undefined = undefined) {
    const raw: Row = {
      id: Number(id),
      preapproval_id: row.mercadoPagoPreapprovalId,
      status: "processed",
      transaction_amount: 60000,
      currency_id: "ARS",
      retry_attempt: 0,
      debit_date: clock.toISOString(),
      last_modified: clock.toISOString(),
      payment: payment === null ? undefined : { id: Number(PAY(id)), status: "approved", status_detail: "accredited", ...payment },
      ...over,
    };
    mp.invoices.set(id, raw);
    return raw;
  }
  const sync = (id: string, source: "WEBHOOK" | "RECONCILIATION" = "WEBHOOK") => syncAuthorizedPayment(id, source, { requestId: "req-c" }, deps());
  const chargesOf = (subId: string) => db.charges.filter((c) => c.subscriptionId === subId);

  it("primer cobro aprobado: una fila, período [trialEndsAt, +1 mes), paidUntil, TRIALING → ACTIVE", async () => {
    const row = await trialingA();
    const trialEnd = row.trialEndsAt as Date;
    advance(7 * DAY + 5_000);
    invoice(row, "1001", { debit_date: trialEnd.toISOString() });
    expect(await sync("1001")).toBe("applied");
    expect(chargesOf(row.id)).toHaveLength(1);
    const c = chargesOf(row.id)[0]!;
    expect(c).toMatchObject({
      tenantId: "tenant-a", subscriptionId: row.id, mercadoPagoAuthorizedPaymentId: "1001", mercadoPagoPaymentId: PAY("1001"),
      status: "APPROVED", mercadoPagoStatus: "processed", statusDetail: "accredited", amount: "60000.00", currency: "ARS", retryAttempt: 0,
    });
    expect(c.approvedAt).toEqual(clock);
    expect(c.periodStart).toEqual(trialEnd);
    expect(c.periodEnd).toEqual(new Date("2027-05-08T12:00:00Z")); // +1 mes calendario sobre trialEndsAt (8 abr 12:00)
    expect(row.status).toBe("ACTIVE");
    expect(row.paidUntil).toEqual(c.periodEnd);
    expect(lastEvent()).toMatchObject({ source: "WEBHOOK", topic: "authorized_payment", resourceId: "1001", result: "APPLIED", requestId: "req-c", tenantId: "tenant-a" });
  });

  it("sin prueba: el primer cobro empieza en approvedAt y PENDING autorizada → ACTIVE", async () => {
    db.plans = [monthly({ trialLength: null, trialUnit: null })];
    await startA();
    const row = subsOf("tenant-a")[0]!;
    mp.authorize(row.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(row.status).toBe("PENDING");
    invoice(row, "1002");
    await sync("1002");
    const c = chargesOf(row.id)[0]!;
    expect(c.periodStart).toEqual(clock);
    expect(c.periodEnd).toEqual(new Date("2027-05-01T12:00:00Z"));
    expect(row).toMatchObject({ status: "ACTIVE", paidUntil: new Date("2027-05-01T12:00:00Z") });
  });

  it("el mismo webhook dos veces y fuera de orden: una fila, período una vez, estado sin retroceder", async () => {
    const row = await trialingA();
    invoice(row, "1001");
    await sync("1001");
    const before = { ...chargesOf(row.id)[0]! };
    advance(60_000);
    expect(await sync("1001")).toBe("unchanged");
    expect(lastEvent()).toMatchObject({ result: "UNCHANGED", topic: "authorized_payment" });
    // llega un rejected viejo del mismo cobro
    invoice(row, "1001", { status: "processed" }, { status: "rejected", status_detail: "cc_rejected_other_reason" });
    expect(await sync("1001")).toBe("unchanged");
    const c = chargesOf(row.id);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ status: "APPROVED", periodStart: before.periodStart, periodEnd: before.periodEnd, approvedAt: before.approvedAt, statusDetail: "accredited" });
    expect(row).toMatchObject({ status: "ACTIVE", paidUntil: before.periodEnd });
  });

  it("renovación: paidUntil +1 mes exacto, una sola vez", async () => {
    const row = await trialingA();
    invoice(row, "1001");
    await sync("1001");
    const first = chargesOf(row.id)[0]!;
    advance(31 * DAY);
    invoice(row, "1002");
    await sync("1002");
    await sync("1002");
    const second = chargesOf(row.id).find((c) => c.mercadoPagoAuthorizedPaymentId === "1002")!;
    expect(second.periodStart).toEqual(first.periodEnd);
    expect(second.periodEnd).toEqual(new Date(new Date(first.periodEnd).setUTCMonth(first.periodEnd.getUTCMonth() + 1)));
    expect(row.paidUntil).toEqual(second.periodEnd);
    expect(chargesOf(row.id)).toHaveLength(2);
  });

  it("rechazo → PAST_DUE sin extender; reintento aprobado → ACTIVE y +1 período una vez", async () => {
    const row = await trialingA();
    invoice(row, "1001");
    await sync("1001");
    const paid = row.paidUntil as Date;
    advance(31 * DAY);
    invoice(row, "1002", { status: "processed" }, { status: "rejected", status_detail: "cc_rejected_insufficient_amount" });
    expect(await sync("1002")).toBe("applied");
    expect(row).toMatchObject({ status: "PAST_DUE", paidUntil: paid });
    expect(chargesOf(row.id).find((c) => c.mercadoPagoAuthorizedPaymentId === "1002")).toMatchObject({ status: "REJECTED", statusDetail: "cc_rejected_insufficient_amount", periodStart: null });

    advance(DAY);
    invoice(row, "1002", { status: "recycling", retry_attempt: 1 }, null);
    await sync("1002");
    expect(chargesOf(row.id).find((c) => c.mercadoPagoAuthorizedPaymentId === "1002")).toMatchObject({ status: "RECYCLING", retryAttempt: 1 });
    expect(row.status).toBe("PAST_DUE");

    advance(2 * DAY);
    invoice(row, "1002", { status: "processed", retry_attempt: 1 });
    await sync("1002");
    await sync("1002");
    const retry = chargesOf(row.id).find((c) => c.mercadoPagoAuthorizedPaymentId === "1002")!;
    expect(retry.status).toBe("APPROVED");
    expect(retry.periodStart).toEqual(paid); // encadena al anterior, no a la fecha de aprobación
    expect(row).toMatchObject({ status: "ACTIVE", paidUntil: retry.periodEnd });
  });

  it("keeps the verified renewal deadline through retries and reopens only the paid clinic", async () => {
    const row = await trialingA();
    invoice(row, "1001");
    expect(await sync("1001")).toBe("applied");
    advance((row.paidUntil as Date).getTime() - clock.getTime());
    const rejectedAt = new Date(clock);
    const endsAt = new Date(rejectedAt.getTime() + 2 * DAY);
    const originalDebit = { debit_date: rejectedAt.toISOString() };
    const failure = { status: "rejected", status_detail: "cc_rejected_insufficient_amount" };
    invoice(row, "1002", originalDebit, failure);
    expect(await sync("1002")).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toEqual({ mode: "full", reason: "grace", endsAt });

    advance(DAY);
    expect(await sync("1002")).toBe("unchanged");
    invoice(row, "1003", {}, failure);
    expect(await sync("1003")).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toEqual({ mode: "full", reason: "grace", endsAt });
    advance(DAY);
    expect(await getTenantAccess("tenant-a", clock)).toEqual({ mode: "read_only", reason: "suspended" });
    expect(await getTenantAccess("tenant-b", clock)).toEqual({ mode: "full", reason: "not_enrolled" });

    invoice(row, "1003");
    expect(await sync("1003")).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toMatchObject({ mode: "full", reason: "paid" });
    expect(await sync("1002")).toBe("unchanged");
    expect(await getTenantAccess("tenant-a", clock)).toMatchObject({ mode: "full", reason: "paid" });
  });

  const DECLINED = { status: "rejected", status_detail: "cc_rejected_insufficient_amount" };
  const SUSPENDED = { mode: "read_only", reason: "suspended" };
  /** Consultorio cuya prueba terminó hace `ms`, sin ningún cobro. */
  async function trialEndedA(ms: number) {
    const row = await trialingA();
    const trialEnd = row.trialEndsAt as Date;
    advance(+trialEnd + ms - clock.getTime());
    return { row, trialEnd };
  }

  it("first charge: 24 hours to confirm it, then 48 hours of grace from its verified rejection", async () => {
    const { row, trialEnd } = await trialEndedA(HOUR);
    expect(await getTenantAccess("tenant-a", clock)).toEqual({ mode: "full", reason: "confirming", endsAt: new Date(+trialEnd + DAY) });
    invoice(row, "1001", { debit_date: trialEnd.toISOString() }, DECLINED);
    expect(await sync("1001")).toBe("applied");
    const grace = { mode: "full", reason: "grace", endsAt: new Date(+clock + 2 * DAY) };
    expect(await getTenantAccess("tenant-a", clock)).toEqual(grace);

    // A retry that moves the debit date, or a new charge, does not restart or remove the grace.
    advance(DAY + 2 * HOUR);
    invoice(row, "1001", { status: "recycling", retry_attempt: 1 }, null);
    await sync("1001");
    invoice(row, "1002", {}, DECLINED);
    await sync("1002");
    expect(await getTenantAccess("tenant-a", clock)).toEqual(grace);
    expect(await getTenantAccess("tenant-a", grace.endsAt)).toEqual(SUSPENDED);
  });

  it.each<[string, boolean, (debit_date: string) => [Row, Row | null], boolean?]>([
    ["reports its debit date", false, (debit_date) => [{ debit_date }, DECLINED]],
    ["comes without the date of an already scheduled charge", true, () => [{ debit_date: undefined }, DECLINED]],
    ["is already a retry, with another date, of a charge known since it was scheduled", true, () => [{ status: "recycling", retry_attempt: 1 }, null]],
    ["has no date, like the charge we knew since it was scheduled", true, () => [{ debit_date: undefined }, DECLINED], true],
  ])("a rejection verified 30 hours late keeps its 48 hours when a retry moves the debit date (it %s)", async (_name, scheduled, rejection, undated) => {
    const { row, trialEnd } = await trialEndedA(HOUR);
    if (scheduled) {
      invoice(row, "1001", { debit_date: undated ? undefined : trialEnd.toISOString(), status: "scheduled" }, null);
      expect(await sync("1001")).toBe("applied");
    }
    advance(DAY + 5 * HOUR);
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
    invoice(row, "1001", ...rejection(trialEnd.toISOString()));
    expect(await sync("1001")).toBe("applied");
    const grace = { mode: "full", reason: "grace", endsAt: new Date(+clock + 2 * DAY) };
    expect(await getTenantAccess("tenant-a", clock)).toEqual(grace);

    for (const retry_attempt of [1, 2]) {
      advance(12 * HOUR);
      invoice(row, "1001", { status: "recycling", retry_attempt }, null);
      expect(await sync("1001")).toBe("applied");
      // The screen still shows and sorts by the date Mercado Pago reports.
      expect(chargesOf(row.id)).toMatchObject([{ status: "RECYCLING", debitDate: clock }]);
      expect(await getTenantAccess("tenant-a", clock)).toEqual(grace);
    }
    expect(await getTenantAccess("tenant-a", new Date(+grace.endsAt - 1))).toEqual(grace);
    expect(await getTenantAccess("tenant-a", grace.endsAt)).toEqual(SUSPENDED);
  });

  it("a late first rejection of a charge nobody saw before its date moved gives no grace: the original date is not guessed", async () => {
    const { row } = await trialEndedA(DAY + 6 * HOUR);
    invoice(row, "1001", { status: "recycling", retry_attempt: 1 }, null);
    expect(await sync("1001")).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
  });

  it("a declined card does not give grace back to a clinic that subscribes while suspended", async () => {
    const { row } = await trialEndedA(5 * DAY);
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
    await cancelTenantSubscription(A, OWNER_A, deps());
    await startA();
    const replacement = subsOf("tenant-a").find((s) => s.id !== row.id)!;
    mp.authorize(replacement.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(replacement.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(replacement).toMatchObject({ trialEndsAt: null });
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
    invoice(replacement, "2001", {}, DECLINED);
    expect(await sync("2001")).toBe("applied");
    expect(replacement.renewalRejectedAt ?? null).toBeNull();
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
    invoice(replacement, "2002");
    expect(await sync("2002")).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toMatchObject({ mode: "full", reason: "paid" });
  });

  it("subscribing minutes after a canceled trial ended gives neither margin nor grace", async () => {
    const row = await trialingA();
    await cancelTenantSubscription(A, OWNER_A, deps());
    advance(+(row.trialEndsAt as Date) + HOUR - clock.getTime());
    await startA();
    const replacement = subsOf("tenant-a").find((s) => s.id !== row.id)!;
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
    mp.authorize(replacement.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(replacement.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
    invoice(replacement, "2001", {}, DECLINED);
    await sync("2001");
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
  });

  it("a full refund of the only payment suspends at the refund, without margin", async () => {
    const { row, trialEnd } = await trialEndedA(HOUR);
    invoice(row, "1001", { debit_date: trialEnd.toISOString() });
    await sync("1001");
    advance(HOUR);
    mp.getPayment.mockResolvedValueOnce({
      id: Number(PAY("1001")), status: "refunded", transaction_amount: 60000, transaction_amount_refunded: 60000,
    });
    expect(await syncSubscriptionPayment(PAY("1001"), "WEBHOOK", {}, deps())).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);
    expect((await readTenantLicenseFacts("tenant-a")).subscription).toMatchObject({ paidUntil: null, coverageRevokedAt: clock });
  });

  it("a late approval of an earlier charge closes an older rejection: the next period keeps its margin and grace", async () => {
    const row = await trialingA();
    const earlierDebit = (row.trialEndsAt as Date).toISOString();
    advance(29 * DAY + 7 * DAY);
    invoice(row, "1002", {}, DECLINED);
    expect(await sync("1002")).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toEqual(SUSPENDED);

    advance(DAY);
    invoice(row, "1001", { debit_date: earlierDebit });
    expect(await sync("1001")).toBe("applied");
    const paidUntil = row.paidUntil as Date;
    expect(paidUntil).toEqual(addBillingPeriod(clock, 1, "MONTHS"));
    expect(await getTenantAccess("tenant-a", clock)).toEqual({ mode: "full", reason: "paid", endsAt: paidUntil });
    expect(await sync("1002")).toBe("unchanged");

    advance(paidUntil.getTime() - clock.getTime());
    expect(await getTenantAccess("tenant-a", clock)).toEqual({
      mode: "full", reason: "confirming", endsAt: new Date(paidUntil.getTime() + DAY),
    });
    advance(HOUR);
    invoice(row, "1003", {}, DECLINED);
    expect(await sync("1003")).toBe("applied");
    expect(await getTenantAccess("tenant-a", clock)).toEqual({
      mode: "full", reason: "grace", endsAt: new Date(clock.getTime() + 2 * DAY),
    });
  });

  it("status desconocido → IGNORED unknown_status con console.warn de los dos strings y nada más", async () => {
    const row = await trialingA();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    invoice(row, "1003", { status: "algo_raro" }, { status: "otro_estado" });
    expect(await sync("1003")).toBe("ignored");
    expect(warn).toHaveBeenCalledWith("[subscriptions] unknown_charge_status", { status: "algo_raro", paymentStatus: "otro_estado" });
    expect(lastEvent()).toMatchObject({ result: "IGNORED", reason: "unknown_status" });
    expect(chargesOf(row.id)).toHaveLength(0);
    warn.mockRestore();
  });

  it("cobro de otra preapproval, otro importe u otra moneda → REJECTED sin filas", async () => {
    const row = await trialingA();
    invoice(row, "1004", { transaction_amount: 59999 });
    expect(await sync("1004")).toBe("rejected");
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "amount_mismatch", tenantId: "tenant-a" });
    invoice(row, "1005", { currency_id: "USD" });
    expect(await sync("1005")).toBe("rejected");
    expect(lastEvent()).toMatchObject({ reason: "currency_mismatch" });
    invoice(row, "1006", { preapproval_id: "pre-ajena" });
    expect(await sync("1006")).toBe("ignored");
    expect(lastEvent()).toMatchObject({ result: "IGNORED", reason: "unknown_preapproval", tenantId: null });
    expect(db.charges).toHaveLength(0);
    expect(row.status).toBe("TRIALING");
  });

  it("recurso inválido (sin id/status) → REJECTED/invalid_resource; cobro apagado → ignored sin consultar", async () => {
    mp.invoices.set("1007", { foo: "bar" });
    expect(await sync("1007")).toBe("rejected");
    expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "invalid_resource" });
    mp.getAuthorizedPayment.mockClear();
    expect(await syncAuthorizedPayment("1007", "WEBHOOK", {}, { ...deps(), env: {} })).toBe("ignored");
    expect(mp.getAuthorizedPayment).not.toHaveBeenCalled();
  });

  it("error del SDK → tira un error genérico y loguea solo el código", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mp.getAuthorizedPayment.mockRejectedValueOnce(Object.assign(new Error("secreto"), { status: 500 }));
    await expect(sync("1008")).rejects.toThrow("mp_unavailable");
    expect(warn).toHaveBeenCalledWith("[subscriptions] mp_error", { op: "get_authorized_payment" });
    warn.mockRestore();
  });

  it("el cobro de A no toca a B", async () => {
    const a = await trialingA();
    await startTenantSubscription(B, OWNER_B, { planId: "plan-mensual", payerEmail: EMAIL }, deps());
    const b = subsOf("tenant-b")[0]!;
    mp.authorize(b.mercadoPagoPreapprovalId);
    await syncSubscriptionByPreapprovalId(b.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    invoice(a, "1001");
    await sync("1001");
    expect(chargesOf(b.id)).toHaveLength(0);
    expect(b).toMatchObject({ status: "TRIALING", paidUntil: null });
    expect(a.status).toBe("ACTIVE");
  });

  it("suscripción CANCELED: el cobro se registra y paidUntil se calcula, pero el estado no cambia", async () => {
    const row = await trialingA();
    await cancelTenantSubscription(A, OWNER_A, deps());
    expect(row.status).toBe("CANCELED");
    invoice(row, "1001");
    await sync("1001");
    expect(chargesOf(row.id)).toHaveLength(1);
    expect(row.status).toBe("CANCELED");
    expect(row.paidUntil).not.toBeNull();
  });

  it("applySnapshot usa los cobros: un sync de la preapproval no baja ACTIVE a TRIALING", async () => {
    const row = await trialingA();
    invoice(row, "1001");
    await sync("1001");
    advance(1_000);
    mp.store.get(row.mercadoPagoPreapprovalId)!.last_modified = new Date(clock.getTime() + 5_000).toISOString();
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(row.status).toBe("ACTIVE");
  });

  describe("syncSubscriptionPayment (devoluciones y card_validation)", () => {
    async function paid() {
      const row = await trialingA();
      invoice(row, "1001");
      await sync("1001");
      invoice(row, "1002", { debit_date: new Date(clock.getTime() + 31 * DAY).toISOString() });
      advance(31 * DAY);
      await sync("1002");
      return row;
    }
    const payment = (id: string, over: Row = {}) => {
      mp.payments.set(PAY(id), { id: Number(PAY(id)), status: "approved", status_detail: "accredited", operation_type: "recurring_payment", transaction_amount: 60000, transaction_amount_refunded: 0, ...over });
      return PAY(id);
    };
    const syncPay = (id: string) => syncSubscriptionPayment(id, "WEBHOOK", { requestId: "req-p" }, deps());

    it("devolución total del último → REFUNDED, paidUntil baja al anterior; el período se conserva", async () => {
      const row = await paid();
      const [c1, c2] = chargesOf(row.id);
      const period = { periodStart: c2!.periodStart, periodEnd: c2!.periodEnd };
      expect(row.paidUntil).toEqual(c2!.periodEnd);
      expect(await syncPay(payment("1002", { status: "refunded", transaction_amount_refunded: 60000 }))).toBe("applied");
      expect(c2).toMatchObject({ status: "REFUNDED", ...period });
      expect(c2!.refundedAt).toEqual(clock);
      expect(row.paidUntil).toEqual(c1!.periodEnd);
      expect(row.status).toBe("ACTIVE");
      expect(lastEvent()).toMatchObject({ topic: "payment", result: "APPLIED", requestId: "req-p", tenantId: "tenant-a" });
      // idempotente
      expect(await syncPay(PAY("1002"))).toBe("unchanged");
      expect(row.paidUntil).toEqual(c1!.periodEnd);
    });

    it("devolución total de uno del medio no cambia paidUntil", async () => {
      const row = await paid();
      const [c1, c2] = chargesOf(row.id);
      await syncPay(payment("1001", { status: "refunded", transaction_amount_refunded: 60000 }));
      expect(c1!.status).toBe("REFUNDED");
      expect(row.paidUntil).toEqual(c2!.periodEnd);
    });

    it("approved con devuelto = total → REFUNDED", async () => {
      const row = await paid();
      await syncPay(payment("1002", { transaction_amount_refunded: 60000 }));
      expect(chargesOf(row.id)[1]!.status).toBe("REFUNDED");
    });

    it("parcial (forma real de S12) y dos payment.updated seguidos → dos UNCHANGED, sin cambios", async () => {
      const row = await paid();
      const before = { ...chargesOf(row.id)[1]! };
      const paidUntil = row.paidUntil;
      const id = payment("1002", { status_detail: "partially_refunded", transaction_amount_refunded: 10000 });
      expect(await syncPay(id)).toBe("unchanged");
      expect(lastEvent()).toMatchObject({ result: "UNCHANGED", reason: "partial_refund" });
      expect(await syncPay(id)).toBe("unchanged");
      expect(db.events.filter((e) => e.reason === "partial_refund")).toHaveLength(2);
      expect(chargesOf(row.id)[1]).toMatchObject({ status: "APPROVED", periodEnd: before.periodEnd, refundedAt: null });
      expect(row.paidUntil).toEqual(paidUntil);
    });

    it("contracargo → CHARGED_BACK y baja paidUntil", async () => {
      const row = await paid();
      await syncPay(payment("1002", { status: "charged_back" }));
      expect(chargesOf(row.id)[1]!.status).toBe("CHARGED_BACK");
      expect(row.paidUntil).toEqual(chargesOf(row.id)[0]!.periodEnd);
    });

    it("payment de $0 card_validation (con o sin prueba) → IGNORED/card_validation, sin tocar cobros ni suscripción", async () => {
      const row = await trialingA();
      const snapshot = { ...row };
      mp.payments.set("555", { id: 555, status: "approved", operation_type: "card_validation", transaction_amount: 0 });
      mp.payments.set("556", { id: 556, status: "approved", transaction_amount: 0 });
      mocks.prisma.subscriptionCharge.findUnique.mockClear();
      mocks.prisma.subscriptionCharge.findMany.mockClear();
      expect(await syncPay("555")).toBe("ignored");
      expect(lastEvent()).toMatchObject({ topic: "payment", result: "IGNORED", reason: "card_validation", tenantId: null });
      expect(await syncPay("556")).toBe("ignored");
      expect(mocks.prisma.subscriptionCharge.findUnique).not.toHaveBeenCalled();
      expect(mocks.prisma.subscriptionCharge.findMany).not.toHaveBeenCalled();
      expect(db.charges).toHaveLength(0);
      expect(row).toEqual(snapshot);
    });

    it("pago desconocido → IGNORED/unknown_payment; recurso inválido → REJECTED; error del SDK tira", async () => {
      payment("1099");
      expect(await syncPay(PAY("1099"))).toBe("ignored");
      expect(lastEvent()).toMatchObject({ result: "IGNORED", reason: "unknown_payment" });
      mp.payments.set("77", { foo: 1 });
      expect(await syncPay("77")).toBe("rejected");
      expect(lastEvent()).toMatchObject({ result: "REJECTED", reason: "invalid_resource" });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      mp.getPayment.mockRejectedValueOnce(new Error("x"));
      await expect(syncPay("78")).rejects.toThrow("mp_unavailable");
      warn.mockRestore();
    });

    it("privacidad: statusDetail sí; nunca el email ni la tarjeta del pago", async () => {
      const row = await trialingA();
      invoice(row, "1001", {}, { payer: { email: "comprador@example.test" }, card: { last_four_digits: "1234" } });
      await sync("1001");
      payment("1001", { payer: { email: "comprador@example.test" }, card: { last_four_digits: "1234" }, status: "refunded" });
      await syncPay(PAY("1001"));
      expect(chargesOf(row.id)[0]!.statusDetail).toBe("accredited");
      const dump = JSON.stringify([db.charges, db.events]);
      expect(dump).not.toContain("comprador@example.test");
      expect(dump).not.toContain("1234");
    });
  });

  describe("cobro confirmado tarde (X11, 2026-12-23): el mes cuenta desde que se cobra", () => {
    const at = (iso: string) => new Date(iso);
    const chargeOf = (row: Row, id: string) => chargesOf(row.id).find((c) => c.mercadoPagoAuthorizedPaymentId === id)!;
    const periodOf = (row: Row, id: string) => [chargeOf(row, id).periodStart, chargeOf(row, id).periodEnd];
    const rejected = { status: "rejected", status_detail: "cc_rejected_insufficient_amount" };
    /** Prueba hasta el 8 abr 12:00 y 1001 aprobado ese día: pagado hasta el 8 may 12:00. */
    async function paidFirstMonth() {
      const row = await trialingA();
      advance(7 * DAY);
      invoice(row, "1001");
      await sync("1001");
      expect(row.paidUntil).toEqual(at("2027-05-08T12:00:00Z"));
      return row;
    }
    /** ... y 1002 (8 may 12:00) rechazado. */
    async function unpaidMonth() {
      const row = await paidFirstMonth();
      advance(30 * DAY);
      invoice(row, "1002", {}, rejected);
      await sync("1002");
      expect(row).toMatchObject({ status: "PAST_DUE", paidUntil: at("2027-05-08T12:00:00Z") });
      return row;
    }
    /** ... y 1003 (débito 8 jun 12:00) confirmado 5 minutos después. */
    async function paidAfterUnpaidMonth() {
      const row = await unpaidMonth();
      advance(31 * DAY);
      invoice(row, "1003");
      advance(5 * 60_000);
      expect(await sync("1003")).toBe("applied");
      return row;
    }

    it("reintento aprobado 4 días después: un mes completo desde la aprobación", async () => {
      const row = await unpaidMonth();
      advance(4 * DAY);
      invoice(row, "1002", { debit_date: "2027-05-08T12:00:00.000Z", retry_attempt: 1 });
      expect(await sync("1002")).toBe("applied");
      expect(chargeOf(row, "1002")).toMatchObject({ status: "APPROVED", approvedAt: clock });
      expect(periodOf(row, "1002")).toEqual([at("2027-05-12T12:00:00Z"), at("2027-06-12T12:00:00Z")]);
      expect(row).toMatchObject({ status: "ACTIVE", paidUntil: at("2027-06-12T12:00:00Z") });
    });

    it("mes salteado: el cobro siguiente da un mes desde la aprobación y deja paidUntil en el futuro", async () => {
      const row = await paidAfterUnpaidMonth();
      expect(periodOf(row, "1003")).toEqual([clock, at("2027-07-08T12:05:00Z")]);
      expect(row).toMatchObject({ status: "ACTIVE", paidUntil: at("2027-07-08T12:05:00Z") });
    });

    it("Mercado Pago corre el día de cobro 5 días: solo ese mes arranca más tarde, no queda un hueco todos los meses", async () => {
      const row = await paidFirstMonth();
      const confirmed = { "1002": "2027-05-13T12:00:00Z", "1003": "2027-06-13T15:00:00Z", "1004": "2027-07-13T09:00:00Z", "1005": "2027-08-13T14:00:00Z" };
      for (const [id, iso] of Object.entries(confirmed)) {
        advance(at(iso).getTime() - clock.getTime());
        invoice(row, id);
        expect(await sync(id)).toBe("applied");
      }
      expect(Object.keys(confirmed).map((id) => periodOf(row, id))).toEqual([
        [at("2027-05-13T12:00:00Z"), at("2027-06-13T12:00:00Z")],
        [at("2027-06-13T12:00:00Z"), at("2027-07-13T12:00:00Z")],
        [at("2027-07-13T12:00:00Z"), at("2027-08-13T12:00:00Z")],
        [at("2027-08-13T12:00:00Z"), at("2027-09-13T12:00:00Z")],
      ]);
      expect(row.paidUntil).toEqual(at("2027-09-13T12:00:00Z"));
    });

    it.each([
      ["la más vieja primero", ["1002", "1003"]],
      ["la más nueva primero", ["1003", "1002"]],
    ] as const)("dos cuotas viejas confirmadas juntas (%s): dos meses completos desde la confirmación", async (_, order) => {
      const row = await paidFirstMonth();
      invoice(row, "1002", { debit_date: "2027-05-08T12:00:00.000Z" });
      invoice(row, "1003", { debit_date: "2027-06-08T12:00:00.000Z" });
      mp.searchAuthorizedPayments.mockImplementation(async () => order.map((id) => structuredClone(mp.invoices.get(id)!)));
      advance(63 * DAY);
      expect(await reconcileOpenSubscriptions(undefined, deps())).toEqual({ processed: 1, failed: 0, skipped: 0 });
      expect(order.map((id) => periodOf(row, id))).toEqual([
        [at("2027-06-10T12:00:00Z"), at("2027-07-10T12:00:00Z")],
        [at("2027-07-10T12:00:00Z"), at("2027-08-10T12:00:00Z")],
      ]);
      expect(row).toMatchObject({ status: "ACTIVE", paidUntil: at("2027-08-10T12:00:00Z") });
    });

    it("repetir el mismo cobro no cambia nada", async () => {
      const row = await paidAfterUnpaidMonth();
      const before = structuredClone({ row, charges: chargesOf(row.id).map((c) => ({ ...c, lastSyncedAt: null })) });
      advance(20 * DAY);
      expect(await sync("1003")).toBe("unchanged");
      expect(await sync("1003", "RECONCILIATION")).toBe("unchanged");
      expect({ row, charges: chargesOf(row.id).map((c) => ({ ...c, lastSyncedAt: null })) }).toEqual(before);
    });

    it("la cuota anterior aprobada después de la posterior no acorta paidUntil: suma su mes al final", async () => {
      const row = await paidAfterUnpaidMonth();
      advance(DAY);
      invoice(row, "1002", { debit_date: "2027-05-08T12:00:00.000Z", retry_attempt: 1 });
      expect(await sync("1002")).toBe("applied");
      expect(periodOf(row, "1003")).toEqual([at("2027-06-08T12:05:00Z"), at("2027-07-08T12:05:00Z")]);
      expect(periodOf(row, "1002")).toEqual([at("2027-07-08T12:05:00Z"), at("2027-08-08T12:05:00Z")]);
      expect(row).toMatchObject({ status: "ACTIVE", paidUntil: at("2027-08-08T12:05:00Z") });
    });

    it("devolución total del cobro nuevo: paidUntil vuelve al anterior y el período se conserva", async () => {
      const row = await paidAfterUnpaidMonth();
      mp.payments.set(PAY("1003"), { id: Number(PAY("1003")), status: "refunded", transaction_amount: 60000, transaction_amount_refunded: 60000 });
      expect(await syncSubscriptionPayment(PAY("1003"), "WEBHOOK", {}, deps())).toBe("applied");
      expect(chargeOf(row, "1003").status).toBe("REFUNDED");
      expect(periodOf(row, "1003")).toEqual([at("2027-06-08T12:05:00Z"), at("2027-07-08T12:05:00Z")]);
      expect(row.paidUntil).toEqual(at("2027-05-08T12:00:00Z"));
    });

    it("un cobro devuelto no sirve de ancla", async () => {
      const row = await paidFirstMonth();
      mp.payments.set(PAY("1001"), { id: Number(PAY("1001")), status: "refunded", transaction_amount: 60000, transaction_amount_refunded: 60000 });
      await syncSubscriptionPayment(PAY("1001"), "WEBHOOK", {}, deps());
      advance(30 * DAY + 5 * 60_000);
      invoice(row, "1002");
      await sync("1002");
      expect(periodOf(row, "1002")).toEqual([clock, at("2027-06-08T12:05:00Z")]);
    });
  });

  it.each([
    ["el último día de cada mes", 31],
    ["el 28 después de febrero", 28],
  ])("ciclo del 31 durante un año, Mercado Pago cobra %s: lo pago nunca vence antes del débito siguiente", async (_, day) => {
    advance(Date.UTC(2027, 0, 24, 12) - clock.getTime()); // la prueba de 7 días termina el 31 ene 12:00
    const row = await trialingA();
    const behind: number[] = [];
    for (let month = 0; month <= 12; month++) {
      const lastDay = new Date(Date.UTC(2027, month + 1, 0)).getUTCDate();
      const debit = Date.UTC(2027, month, month < 2 ? lastDay : Math.min(day, lastDay), 12);
      advance(debit + 5 * 60_000 - clock.getTime()); // cobro en fecha, confirmado 5 minutos después
      if (month > 0) behind.push(clock.getTime() - row.paidUntil.getTime());
      invoice(row, `${4000 + month}`, { debit_date: new Date(debit).toISOString() });
      expect(await sync(`${4000 + month}`)).toBe("applied");
    }
    expect(Math.max(...behind)).toBe(5 * 60_000); // solo la demora de confirmar, muy por debajo de las 24 h
    expect(row).toMatchObject({ status: "ACTIVE", paidUntil: new Date("2028-02-29T12:00:00Z") });
  });

  describe("webhook y conciliación", () => {
    it("subscription_authorized_payment y payment se rutean al dominio", async () => {
      const row = await trialingA();
      invoice(row, "1001");
      expect(await handleSubscriptionWebhook({ topic: "subscription_authorized_payment", resourceId: "1001", requestId: "r" }, deps())).toBe("processed");
      expect(chargesOf(row.id)).toHaveLength(1);
      mp.payments.set(PAY("1001"), { id: Number(PAY("1001")), status: "refunded", transaction_amount: 60000 });
      expect(await handleSubscriptionWebhook({ topic: "payment", resourceId: PAY("1001"), requestId: "r" }, deps())).toBe("processed");
      expect(chargesOf(row.id)[0]!.status).toBe("REFUNDED");
    });

    it("reconcileOpenSubscriptions sincroniza los cobros de la suscripción (sin eventos UNCHANGED de cobros)", async () => {
      const row = await trialingA();
      invoice(row, "1001");
      expect(await reconcileOpenSubscriptions(undefined, deps())).toEqual({ processed: 1, failed: 0, skipped: 0 });
      expect(mp.searchAuthorizedPayments).toHaveBeenCalledWith(row.mercadoPagoPreapprovalId);
      expect(chargesOf(row.id)).toHaveLength(1);
      expect(row.status).toBe("ACTIVE");
      const paidUntil = row.paidUntil;
      const events = db.events.filter((e) => e.topic === "authorized_payment").length;
      advance(60_000);
      await reconcileOpenSubscriptions(undefined, deps());
      expect(row.paidUntil).toEqual(paidUntil);
      expect(chargesOf(row.id)).toHaveLength(1);
      expect(db.events.filter((e) => e.topic === "authorized_payment")).toHaveLength(events);
    });

    it("si la búsqueda trae un processed sin pago, se consulta el cobro completo", async () => {
      const row = await trialingA();
      invoice(row, "1001", {}, null);
      mp.getAuthorizedPayment.mockImplementationOnce(async () => ({ ...mp.invoices.get("1001")!, payment: { id: 9001, status: "approved" } }));
      await reconcileOpenSubscriptions(undefined, deps());
      expect(mp.getAuthorizedPayment).toHaveBeenCalledWith("1001");
      expect(chargesOf(row.id)[0]).toMatchObject({ status: "APPROVED" });
    });

    it("un error de la búsqueda de cobros cuenta como failed y no frena a las demás", async () => {
      await startA();
      await startTenantSubscription(B, OWNER_B, { planId: "plan-mensual", payerEmail: EMAIL }, deps());
      const [a, b] = [subsOf("tenant-a")[0]!, subsOf("tenant-b")[0]!];
      for (const r of [a, b]) {
        mp.authorize(r.mercadoPagoPreapprovalId);
        await syncSubscriptionByPreapprovalId(r.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
      }
      invoice(b, "2001");
      mp.searchAuthorizedPayments.mockImplementation(async (pre: string) => {
        if (pre === a.mercadoPagoPreapprovalId) throw new Error("boom");
        return [...mp.invoices.values()].filter((i) => i.preapproval_id === pre).map((i) => structuredClone(i));
      });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const onError = vi.fn();
      expect(await reconcileOpenSubscriptions(onError, deps())).toEqual({ processed: 1, failed: 1, skipped: 0 });
      expect(onError).toHaveBeenCalledWith(a.id);
      expect(chargesOf(b.id)).toHaveLength(1);
      warn.mockRestore();
    });

    it("reconcileSubscriptionRefunds: aplica devoluciones, aísla fallas y mira solo cobros APPROVED recientes del modo actual", async () => {
      const row = await trialingA();
      invoice(row, "1001");
      await sync("1001");
      advance(31 * DAY);
      invoice(row, "1002");
      await sync("1002");
      const [c1, c2] = chargesOf(row.id);
      mp.payments.set(PAY("1001"), { id: Number(PAY("1001")), status: "approved", transaction_amount: 60000, transaction_amount_refunded: 60000 });
      mp.getPayment.mockImplementation(async (id: string) => {
        if (id === PAY("1002")) throw new Error("boom");
        return structuredClone(mp.payments.get(id)!);
      });
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const onError = vi.fn();
      expect(await reconcileSubscriptionRefunds(onError, deps())).toEqual({ processed: 1, failed: 1, skipped: 0 });
      expect(onError).toHaveBeenCalledWith(c2!.id);
      expect(c1!.status).toBe("REFUNDED");
      expect(c2!.status).toBe("APPROVED");
      warn.mockRestore();

      // fuera de los 180 días o de otro modo: no se consultan
      mp.getPayment.mockClear();
      advance(200 * DAY);
      expect(await reconcileSubscriptionRefunds(undefined, deps())).toEqual({ processed: 0, failed: 0, skipped: 0 });
      expect(mp.getPayment).not.toHaveBeenCalled();
    });

    it("reconcileSubscriptionRefunds: cobro apagado → 0/0/0 sin consultas; modo distinto → no consulta", async () => {
      expect(await reconcileSubscriptionRefunds(undefined, { ...deps(), env: {} })).toEqual({ processed: 0, failed: 0, skipped: 0 });
      expect(mocks.prisma.subscriptionCharge.findMany).not.toHaveBeenCalled();
      const row = await trialingA();
      invoice(row, "1001");
      await sync("1001");
      row.mode = "LIVE";
      mp.getPayment.mockClear();
      expect(await reconcileSubscriptionRefunds(undefined, deps())).toEqual({ processed: 0, failed: 0, skipped: 0 });
      expect(mp.getPayment).not.toHaveBeenCalled();
    });
  });

  describe("vista", () => {
    it("paidUntil, últimos 6 cobros (debitDate ?? createdAt desc, sin ids de MP) y motivo del rechazo en PAST_DUE", async () => {
      const row = await trialingA();
      for (let i = 1; i <= 7; i++) {
        advance(31 * DAY);
        invoice(row, `300${i}`);
        await sync(`300${i}`);
      }
      advance(31 * DAY);
      invoice(row, "3999", {}, { status: "rejected", status_detail: "cc_rejected_insufficient_amount" });
      await sync("3999");
      const view = await getTenantSubscriptionView(A, OWNER_A, deps());
      expect(view.subscription).toMatchObject({ status: "PAST_DUE", paidUntil: row.paidUntil });
      expect(view.recentCharges).toHaveLength(6);
      expect(view.recentCharges[0]).toEqual({ date: clock, amountText: formatPrice("60000.00", "ARS"), status: "REJECTED" });
      expect(view.recentCharges.map((c) => c.status)).toEqual(["REJECTED", "APPROVED", "APPROVED", "APPROVED", "APPROVED", "APPROVED"]);
      expect(view.pastDueReasonText).toBe("fondos insuficientes");
      expect(JSON.stringify(view)).not.toMatch(/3999|9300|preapproval|pre-/);
    });

    it("sin cobros: listas vacías y sin motivo; apagado: vacío", async () => {
      await trialingA();
      const view = await getTenantSubscriptionView(A, OWNER_A, deps());
      expect(view).toMatchObject({ recentCharges: [], pastDueReasonText: null });
      expect(view.subscription!.paidUntil).toBeNull();
      expect(await getTenantSubscriptionView(A, OWNER_A, { ...deps(), env: {} })).toMatchObject({ recentCharges: [], pastDueReasonText: null });
    });

    it("PAST_DUE con RECYCLING y sin detalle → motivo genérico", async () => {
      const row = await trialingA();
      invoice(row, "1001");
      await sync("1001");
      advance(31 * DAY);
      invoice(row, "1002", { status: "recycling" }, null);
      await sync("1002");
      const view = await getTenantSubscriptionView(A, OWNER_A, deps());
      expect(view.pastDueReasonText).toBe("el medio de pago fue rechazado");
    });
  });

  describe("prueba de Numa, exentos y cobro prendido (HU-036)", () => {
    // Las horas de estos casos se cuentan desde el arranque. Salvo que diga otra cosa, ahí termina la prueba de Numa.
    let start: Date;
    const at = (hour: number, ms = 0) => new Date(+start + hour * HOUR + ms);
    const hourOf = (date: Date) => (+date - +start) / HOUR;
    const open = () => subsOf("tenant-a").find((s) => s.status !== "CANCELED")!;
    const license = async () => (({ mode, reason }) => `${mode} ${reason}`)(await getTenantAccess("tenant-a", clock));
    const own = async () => (await readTenantLicenseFacts("tenant-a")).own;
    const trialEndsAt = (hour: number) => ({ trial: { startedAt: at(hour - 30 * 24), endsAt: at(hour) } });
    let lastInvoice: number;
    const charge = (payment?: Row) => {
      invoice(open(), String(++lastInvoice), {}, payment);
      return sync(String(lastInvoice));
    };
    const giveBack = (status: "refunded" | "charged_back") => {
      const id = db.charges.filter((c) => c.status === "APPROVED").at(-1)!.mercadoPagoPaymentId as string;
      mp.payments.set(id, { id: Number(id), status, transaction_amount: 60000, transaction_amount_refunded: 60000 });
      return syncSubscriptionPayment(id, "WEBHOOK", {}, deps());
    };
    const EVENTS = {
      authorize: async () => {
        await startA();
        mp.authorize(open().mercadoPagoPreapprovalId);
        return syncSubscriptionByPreapprovalId(open().mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
      },
      approve: () => charge(),
      decline: () => charge(DECLINED),
      /** Mercado Pago reintenta el último cobro rechazado y corre su fecha. */
      retry: () => {
        invoice(open(), String(lastInvoice), { status: "recycling", retry_attempt: 1 }, null);
        return sync(String(lastInvoice));
      },
      cancel: () => cancelTenantSubscription(A, OWNER_A, deps()),
      refund: () => giveBack("refunded"),
      chargeback: () => giveBack("charged_back"),
    };
    type Path = [hour: number, event: keyof typeof EVENTS][];
    let since: Date | null; // desde cuándo no opera, visto desde afuera
    let suspensions: number[];

    beforeEach(() => {
      start = now();
      since = null;
      suspensions = [];
      lastInvoice = 1000;
      db.plans = [monthly({ trialLength: null, trialUnit: null })];
      db.tenants["tenant-a"] = trialEndsAt(0);
    });

    /** Hora por hora con las funciones reales. Todos los límites caen en una hora justa, así que la primera hora en solo
     *  lectura es el instante en que dejó de operar: esa es la fecha de la suspensión, y no cambia hasta que vuelva.
     *  Devuelve las horas en que empezó cada una. */
    async function live(until: number, path: Path = []) {
      const look = async () => {
        const { subscription, own } = await readTenantLicenseFacts("tenant-a");
        const readOnly = resolveTenantLicense(subscription, clock, own).mode === "read_only";
        if (readOnly && !since) suspensions.push(hourOf(since = now()));
        if (!readOnly) since = null;
        expect(tenantSuspendedAt(subscription, clock, own), `hora ${hourOf(clock)}`).toEqual(since);
        // P6: con el cobro apagado, en el mismo estado, opera.
        expect(resolveTenantLicense(subscription, clock, { ...own, billingEnabledAt: null }).mode).toBe("full");
      };
      for (; hourOf(clock) <= until; advance(HOUR)) {
        await look();
        for (const [, event] of path.filter(([hour]) => hour === hourOf(clock))) {
          expect(await EVENTS[event](), `hora ${hourOf(clock)}: ${event}`).toEqual(event === "cancel" ? { ok: true } : "applied");
          await look();
        }
      }
      expect(mocks.prisma.subscriptionBillingSwitch.createMany).not.toHaveBeenCalled(); // solo lo escribe el bot
      expect(mocks.prisma.subscriptionBillingSwitch.updateMany).not.toHaveBeenCalled();
      return suspensions;
    }

    const NONE = { trial: null }, EXEMPT = { billingExemptAt: new Date(0) };
    // Un mes pago a la hora 11 termina a la 731 (abril).
    it.each<[string, Row, Path, number, number[], string]>([
      ["autoriza y el cobro se verifica en una hora", {}, [[10, "authorize"], [11, "approve"]], 40, [0], "full paid"],
      ["autoriza y cancela tres veces", {}, [[10, "authorize"], [12, "cancel"], [40, "authorize"], [70, "cancel"], [80, "authorize"], [81, "cancel"]], 120, [0], "read_only trial_ended"],
      ["autoriza y el cobro no llega nunca", {}, [[10, "authorize"]], 60, [0], "read_only suspended"],
      ["autoriza una hora antes del límite y se verifica dos horas después", { enabled: -24 }, [[47, "authorize"], [49, "approve"]], 60, [48], "full paid"],
      ["lo mismo, y el cobro no llega nunca", { enabled: -24 }, [[47, "authorize"]], 100, [48], "read_only suspended"],
      ["paga un mes, cancela, el mes termina y se lo devuelven", {}, [[10, "authorize"], [11, "approve"], [20, "cancel"], [760, "refund"]], 770, [0, 731], "read_only suspended"],
      ["lo mismo con un contracargo", {}, [[10, "authorize"], [11, "approve"], [20, "cancel"], [760, "chargeback"]], 770, [0, 731], "read_only suspended"],
      ["paga un mes, no cancela y se lo devuelven terminado, con el margen vencido", {}, [[10, "authorize"], [11, "approve"], [760, "refund"]], 770, [0, 755], "read_only suspended"],
      ["lo mismo, dentro de las 24 horas de margen", {}, [[10, "authorize"], [11, "approve"], [740, "refund"]], 770, [0, 755], "read_only suspended"],
      ["un reintento después de esa devolución no quita la gracia", {}, [[10, "authorize"], [11, "approve"], [733, "decline"], [735, "refund"], [745, "retry"]], 790, [0, 781], "read_only suspended"],
      ["sin prueba ni exención: cancela, vuelve y se rechaza", NONE, [[10, "authorize"], [20, "cancel"], [30, "authorize"], [40, "decline"]], 60, [10], "read_only suspended"],
      ["exento: autoriza, se rechaza, cancela y vuelve", { ...NONE, ...EXEMPT }, [[10, "authorize"], [11, "decline"], [20, "retry"], [30, "cancel"], [40, "authorize"]], 60, [], "full exempt"],
      ["exento: paga y se lo devuelven con el mes en curso", { ...NONE, ...EXEMPT }, [[10, "authorize"], [11, "approve"], [100, "refund"]], 120, [100], "read_only suspended"],
      ["exento: lo mismo con un contracargo, y cancela", { ...NONE, ...EXEMPT }, [[10, "authorize"], [11, "approve"], [100, "chargeback"], [110, "cancel"]], 120, [100], "read_only suspended"],
      ["exento: paga, cancela y se lo devuelven terminado", { ...NONE, ...EXEMPT }, [[10, "authorize"], [11, "approve"], [20, "cancel"], [760, "refund"]], 770, [731], "read_only suspended"],
    ])("recorrido: %s", async (_name, { enabled, ...tenant }, path, until, suspensions, final) => {
      Object.assign(db.tenants["tenant-a"]!, tenant);
      if (enabled) db.switches = [{ mode: "SANDBOX", enabledAt: at(enabled) }];
      expect(await live(until, path)).toEqual(suspensions);
      expect(await license()).toBe(final);
    });

    it("canceló con días gratis, volvió tarde y se rechazó: suspended, con la misma fecha y el primer rechazo", async () => {
      db.tenants["tenant-a"] = trialEndsAt(48);
      db.plans = [monthly()]; // 7 días gratis, una sola vez: terminan a la hora 168
      expect(await live(169, [[0, "authorize"], [24, "cancel"]])).toEqual([168]);
      expect(await license()).toBe("read_only trial_ended");

      await live(180, [[175, "authorize"]]);
      expect([await license(), (await own()).firstChargePendingSince]).toEqual(["read_only suspended", at(175)]);
      // Ni un reintento ni otro cobro rechazado mueven la fecha.
      await live(200, [[181, "decline"], [190, "retry"], [195, "decline"]]);
      expect([await license(), await own()]).toMatchObject(["read_only suspended", { firstChargePendingSince: null, firstChargeRejectedAt: at(181) }]);
      expect(await live(210, [[205, "cancel"]])).toEqual([168]);
      expect([await license(), (await own()).firstChargeRejectedAt]).toEqual(["read_only trial_ended", null]);
    });

    it("firstChargeRejectedAt es nulo si el rechazo dio las 48 horas, si hubo un cobro aprobado o si espera el cobro", async () => {
      await live(12, [[10, "authorize"], [11, "approve"]]);
      expect(await own()).toMatchObject({ firstChargePendingSince: null, firstChargeRejectedAt: null });
      await live(733, [[733, "decline"]]);
      expect([await license(), (await own()).firstChargeRejectedAt]).toEqual(["full grace", null]);
      await live(800, [[790, "decline"]]); // otra cuota, ya suspendida: pagó una vez, no es su primer cobro
      expect([await license(), (await own()).firstChargeRejectedAt]).toEqual(["read_only suspended", null]);
    });

    it.each([
      ["en prueba", () => trialEndsAt(48), { mode: "full", reason: "numa_trial" }, "read_only trial_ended"],
      ["exento", () => EXEMPT, { mode: "full", reason: "exempt" }, "full exempt"],
    ] as const)("%s: un checkout abierto o abandonado no cambia nada", async (_name, tenant, access, final) => {
      db.tenants["tenant-a"] = tenant();
      for (const step of [() => startA(), () => mp.cancelPreapproval(open().mercadoPagoPreapprovalId), () => startA()]) {
        const before = await getTenantAccess("tenant-a", clock);
        expect(before).toMatchObject(access);
        await step();
        const checkout = subsOf("tenant-a").find((s) => s.mercadoPagoStatus === "pending");
        if (checkout) await syncSubscriptionByPreapprovalId(checkout.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
        expect(await getTenantAccess("tenant-a", clock)).toEqual(before);
      }
      expect(subsOf("tenant-a").map((s) => [s.status, s.authorizedAt])).toEqual([["CANCELED", null], ["PENDING", null]]);
      advance(48 * HOUR);
      expect(await license()).toBe(final);
    });

    it("un cobro verificado antes que su autorización da acceso: paid", async () => {
      await startA();
      await charge();
      expect((await readTenantLicenseFacts("tenant-a")).subscription).toMatchObject({ enrolled: false, authorizedAt: null });
      expect(await getTenantAccess("tenant-a", clock)).toEqual({ mode: "full", reason: "paid", endsAt: open().paidUntil });
    });

    it("la prueba termina en la hora justa, sin tocar a otro consultorio", async () => {
      db.tenants["tenant-b"] = trialEndsAt(1);
      expect(await getTenantAccess("tenant-a", at(0, -1))).toEqual({ mode: "full", reason: "numa_trial", endsAt: at(0) });
      expect(await getTenantAccess("tenant-a", at(0))).toEqual({ mode: "read_only", reason: "trial_ended" });
      expect(await getTenantAccess("tenant-b", at(0))).toEqual({ mode: "full", reason: "numa_trial", endsAt: at(1) });
    });

    describe("lecturas", () => {
      // Abierta, rechazada y sin gracia: hace las cinco lecturas.
      const READS = ["tenantSubscription.findMany", "tenant.findUnique", "subscriptionBillingSwitch.findUnique", "subscriptionCharge.findMany", "subscriptionCharge.findMany"];
      const read = (name: string) => name.split(".").reduce((node, key) => node[key], mocks.prisma) as ReturnType<typeof vi.fn>;
      beforeEach(async () => {
        await EVENTS.authorize();
        await EVENTS.decline();
        vi.clearAllMocks();
      });

      it("todas van por la transacción recibida", async () => {
        const seen: string[] = [];
        const tx: Row = {};
        for (const name of new Set(READS)) {
          const [model, method] = name.split(".") as [string, string];
          const original = read(name).getMockImplementation()!;
          tx[model] = { [method]: (...args: unknown[]) => (seen.push(name), original(...args)) };
        }
        expect(await getTenantAccess("tenant-a", clock, tx as never)).toEqual({ mode: "read_only", reason: "suspended" });
        expect(seen).toEqual(READS);
        for (const name of READS) expect(read(name)).not.toHaveBeenCalled();
      });

      it.each(READS.map((name, i) => [i + 1, name] as const))("si falla la %i (%s), tira: no es exento, vencido ni cobro apagado", async (n, name) => {
        db.tenants["tenant-a"] = EXEMPT;
        if (n === 5) read(name).mockResolvedValueOnce([]);
        read(name).mockRejectedValueOnce(new Error("db down"));
        await expect(getTenantAccess("tenant-a", clock)).rejects.toThrow("db down");
      });
    });

    describe("cobro prendido o apagado (D3)", () => {
      const set = (env: Record<string, string | undefined>) => syncSubscriptionBillingSwitch({ env, now });

      it("prenderlo guarda la hora una vez: ni un reinicio ni dos corridas a la vez la mueven", async () => {
        db.switches = [];
        expect(await license()).toBe("full billing_off");
        expect((await Promise.all([set(ENV), set(ENV)])).sort()).toEqual(["enabled", "unchanged"]);
        const deadline = { mode: "full", reason: "billing_deadline", endsAt: at(72) };
        expect(await getTenantAccess("tenant-a", clock)).toEqual(deadline);
        advance(71 * HOUR);
        expect(await set(ENV)).toBe("unchanged");
        expect(await getTenantAccess("tenant-a", at(72, -1))).toEqual(deadline);
        expect(await getTenantAccess("tenant-a", at(72))).toEqual({ mode: "read_only", reason: "trial_ended" });
      });

      it.each([["apagado", {}], ["mal configurado", { ...ENV, ARZIUM_MERCADOPAGO_ACCESS_TOKEN: "" }]])("%s: opera quien estaba suspendido, y al prenderlo hay otras 72 horas", async (_name, env) => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        await EVENTS.authorize();
        await EVENTS.decline();
        expect(await license()).toBe("read_only suspended");
        expect([await set(env), await set(env)]).toEqual(["disabled", "unchanged"]);
        expect(await license()).toBe("full billing_off");
        advance(100 * HOUR);
        expect(await set(ENV)).toBe("enabled");
        expect(await getTenantAccess("tenant-a", at(172, -1))).toEqual({ mode: "full", reason: "billing_deadline", endsAt: at(172) });
        expect(await getTenantAccess("tenant-a", at(172))).toEqual({ mode: "read_only", reason: "suspended" });
        warn.mockRestore();
      });
    });
  });
});

// ---------------------------------------------------------------------------
// HU-029c: pendientes del review de la 029b (P-b1, P-b2, P-b3)
// ---------------------------------------------------------------------------

describe("pendientes de 029b (P-b1..P-b3)", () => {
  it("P-b1: restart y paso 5 filtran por mode (no abandonan ni devuelven una suscripción de otro modo)", async () => {
    db.subs.push({
      id: "sub-live", tenantId: "tenant-a", planId: "plan-mensual", startedByUserId: "owner-a", mode: "LIVE", status: "PENDING",
      externalReference: "sub_live", mercadoPagoPreapprovalId: "pre-live", checkoutUrl: "https://mp.example/live", checkoutPayerEmail: EMAIL,
      checkoutCreateLeaseUntil: null, authorizedAt: null, cancelRequestedAt: null, createdAt: new Date(clock), amount: "60000.00",
      currency: "ARS", frequency: 1, frequencyUnit: "MONTHS", trialGranted: false, paidUntil: null,
    });
    mocks.prisma.tenantSubscription.findFirst.mockClear();
    // En la base real el índice parcial (una abierta por consultorio) hace fallar la creación: lo que importa es lo que no se toca.
    await startA({ restart: true }).catch(() => undefined);
    expect(mp.cancelPreapproval).not.toHaveBeenCalled();
    expect(db.subs.find((s) => s.id === "sub-live")).toMatchObject({ status: "PENDING", cancelRequestedAt: null, checkoutUrl: "https://mp.example/live" });
    const lookups = mocks.prisma.tenantSubscription.findFirst.mock.calls
      .map(([a]: [Row]) => a.where)
      .filter((w: Row) => w.status !== undefined && w.mode === undefined);
    expect(lookups).toEqual([]);
  });

  it("P-b2: restart_unconfirmed deja cancelRequestedAt en null (un cancelled posterior de la cuenta de MP se atribuye a MERCADO_PAGO)", async () => {
    await startA();
    const row = subsOf("tenant-a")[0]!;
    mp.cancelPreapproval.mockImplementationOnce(async () => ({}));
    expect(await startA({ restart: true })).toEqual({ ok: false, error: "restart_unconfirmed" });
    expect(row.cancelRequestedAt).toBeNull();
    advance(60_000);
    mp.store.get(row.mercadoPagoPreapprovalId)!.status = "cancelled";
    mp.store.get(row.mercadoPagoPreapprovalId)!.last_modified = new Date(clock.getTime() + 1_000).toISOString();
    await syncSubscriptionByPreapprovalId(row.mercadoPagoPreapprovalId, "WEBHOOK", {}, deps());
    expect(row).toMatchObject({ status: "CANCELED", cancelOrigin: "MERCADO_PAGO" });
  });

  it("P-b2: si la búsqueda falla antes de marcar, tampoco queda cancelRequestedAt; y si MP dice authorized se limpia", async () => {
    await startA();
    const row = subsOf("tenant-a")[0]!;
    mp.getPreapproval.mockImplementationOnce(async () => {
      throw new Error("down");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await startA({ restart: true })).toEqual({ ok: false, error: "restart_unconfirmed" });
    expect(row.cancelRequestedAt).toBeNull();
    warn.mockRestore();
    mp.authorize(row.mercadoPagoPreapprovalId);
    expect(await startA({ restart: true })).toEqual({ ok: false, error: "already_subscribed" });
    expect(row.cancelRequestedAt).toBeNull();
  });

  it("P-b3: durante el abandono, otra pestaña que hace start recibe checkout_in_progress y no el checkoutUrl viejo; el lease se libera si no se confirma", async () => {
    await startA();
    const row = subsOf("tenant-a")[0]!;
    const oldUrl = row.checkoutUrl;
    let concurrent: unknown;
    mp.cancelPreapproval.mockImplementationOnce(async () => {
      concurrent = await startA();
      return {}; // y MP no confirma
    });
    mocks.prisma.$executeRaw.mockClear();
    expect(await startA({ restart: true })).toEqual({ ok: false, error: "restart_unconfirmed" });
    expect(concurrent).toEqual({ ok: false, error: "checkout_in_progress" });
    expect(mocks.prisma.$executeRaw).toHaveBeenCalled(); // tomó el advisory lock del consultorio
    expect(row).toMatchObject({ status: "PENDING", checkoutUrl: oldUrl, checkoutCreateLeaseUntil: null });
    // sin lease, la otra pestaña vuelve a recibir el checkout guardado
    expect(await startA()).toEqual({ ok: true, checkoutUrl: oldUrl });
  });

  it("P-b3: abandono exitoso: otra pestaña que hace start durante la cancelación no recibe la URL vieja", async () => {
    await startA();
    const old = subsOf("tenant-a")[0]!;
    const oldUrl = old.checkoutUrl;
    const results: unknown[] = [];
    const original = mp.cancelPreapproval.getMockImplementation()!;
    mp.cancelPreapproval.mockImplementationOnce(async (id: string) => {
      results.push(await startA());
      return original(id);
    });
    expect((await startA({ restart: true })).ok).toBe(true);
    expect(results).toEqual([{ ok: false, error: "checkout_in_progress" }]);
    expect(old.status).toBe("CANCELED");
    expect(JSON.stringify(results)).not.toContain(String(oldUrl));
  });
});
