// HU-026 signup and HU-036 trial integration tests against disposable PostgreSQL only.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { prisma } from "../index";
import { loadAccessFacts, registerGoogleIdentity } from "../domain/tenantAccess";
import { createOrResumeTenantOnboarding } from "../domain/tenantOnboarding";
import { provisionOnboardedClinic } from "../domain/tenantOnboardingProvisioning";
import { resolvePrimaryAgenda } from "../domain/tenantScope";
import { hasOwnPanelAccess, hasUsedTrial } from "../domain/tenantTrial";

if (
  process.env.TENANT_ONBOARDING_DISPOSABLE !== "1" ||
  !/^postgresql:\/\/postgres:[a-f0-9]{36}@127\.0\.0\.1:\d+\/tenant_onboarding$/.test(
    process.env.DATABASE_URL ?? "",
  )
) {
  throw new Error(
    "Refusing to run without TENANT_ONBOARDING_DISPOSABLE=1 and a disposable localhost tenant_onboarding DATABASE_URL.",
  );
}

const now = new Date("2026-11-25T22:00:00.000Z");
const later = new Date("2026-11-25T22:05:00.000Z");

after(async () => {
  await prisma.$disconnect();
});

async function createVerifiedIdentity(subject: string, email: string): Promise<string> {
  const reg = await registerGoogleIdentity({ subject, email }, now, prisma);
  assert.equal(reg.status, "linked");
  return reg.userId;
}

test("Alta 1: two verified identities create separate clinics and each resumes only its own as OWNER", async () => {
  const userA = await createVerifiedIdentity("hu026-sub-alpha", "alpha@example.test");
  const userB = await createVerifiedIdentity("hu026-sub-beta", "beta@example.test");

  const clinicA = await createOrResumeTenantOnboarding({
    userId: userA,
    name: "Consultorio Alpha",
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const clinicB = await createOrResumeTenantOnboarding({
    userId: userB,
    name: "Consultorio Beta",
    timeZone: "America/Montevideo",
  });

  assert.equal(clinicA.role, "OWNER");
  assert.equal(clinicB.role, "OWNER");
  assert.notEqual(clinicA.tenantId, clinicB.tenantId);

  const factsA = await loadAccessFacts(userA, later, prisma);
  const factsB = await loadAccessFacts(userB, later, prisma);
  assert.deepEqual(factsA?.memberships, [{ tenantId: clinicA.tenantId, role: "OWNER" }]);
  assert.deepEqual(factsB?.memberships, [{ tenantId: clinicB.tenantId, role: "OWNER" }]);

  const resumedA = await createOrResumeTenantOnboarding({
    userId: userA,
    name: "Consultorio Alpha",
    timeZone: "America/Argentina/Buenos_Aires",
  });
  const resumedB = await createOrResumeTenantOnboarding({
    userId: userB,
    name: "Consultorio Beta",
    timeZone: "America/Montevideo",
  });
  assert.deepEqual(resumedA, { tenantId: clinicA.tenantId, role: "OWNER", name: "Consultorio Alpha", timeZone: "America/Argentina/Buenos_Aires" });
  assert.deepEqual(resumedB, { tenantId: clinicB.tenantId, role: "OWNER", name: "Consultorio Beta", timeZone: "America/Montevideo" });
});

test("Alta 2: sequential, parallel, and post-re-login retries return the same clinic without duplicating tenant or OWNER membership", async () => {
  const subject = "hu026-sub-retry";
  const email = "retry@example.test";
  const userId = await createVerifiedIdentity(subject, email);
  const tenantsBefore = await prisma.tenant.count();

  const parallel = await Promise.all(
    Array.from({ length: 6 }, () =>
      createOrResumeTenantOnboarding({
        userId,
        name: "Consultorio Concurrente",
        timeZone: "America/Argentina/Buenos_Aires",
      }),
    ),
  );

  const uniqueTenantIds = new Set(parallel.map((r) => r.tenantId));
  assert.equal(uniqueTenantIds.size, 1);
  const [tenantId] = uniqueTenantIds;
  assert.ok(tenantId);
  for (const res of parallel) {
    assert.equal(res.role, "OWNER");
  }

  // Re-login with the same Google identity and retry onboarding.
  const relogin = await registerGoogleIdentity({ subject, email }, later, prisma);
  assert.deepEqual(relogin, { status: "linked", userId });

  const afterRelogin = await createOrResumeTenantOnboarding({
    userId,
    name: "Consultorio Concurrente",
    timeZone: "America/Argentina/Buenos_Aires",
  });
  assert.equal(afterRelogin.tenantId, tenantId);
  assert.equal(afterRelogin.role, "OWNER");

  const tenantsAfter = await prisma.tenant.count();
  assert.equal(tenantsAfter, tenantsBefore + 1);

  const memberships = await prisma.tenantMembership.findMany({ where: { userId } });
  assert.equal(memberships.length, 1);
  assert.equal(memberships[0]?.tenantId, tenantId);
  assert.equal(memberships[0]?.role, "OWNER");

  const facts = await loadAccessFacts(userId, later, prisma);
  assert.deepEqual(facts?.memberships, [{ tenantId, role: "OWNER" }]);
});

test("Alta 3: membership creation failure rolls back without an orphaned clinic and allows a clean retry", async () => {
  const userId = await createVerifiedIdentity("hu026-sub-rollback", "rollback@example.test");
  const tenantsBefore = await prisma.tenant.count();

  // Inject a real database failure only for the synthetic identity in this case.
  await prisma.$executeRaw`
    CREATE FUNCTION hu026_fail_membership() RETURNS trigger AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM "User" WHERE id = NEW."userId" AND "googleSubject" = 'hu026-sub-rollback') THEN
        RAISE EXCEPTION 'simulated membership creation failure';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql`;
  await prisma.$executeRaw`
    CREATE TRIGGER hu026_fail_membership_trg
      BEFORE INSERT ON "TenantMembership"
      FOR EACH ROW EXECUTE FUNCTION hu026_fail_membership()`;

  try {
    await assert.rejects(
      () =>
        createOrResumeTenantOnboarding({
          userId,
          name: "Consultorio Rollback",
          timeZone: "America/Argentina/Buenos_Aires",
        }),
      /simulated membership creation failure/,
    );
  } finally {
    await prisma.$executeRaw`DROP TRIGGER hu026_fail_membership_trg ON "TenantMembership"`;
    await prisma.$executeRaw`DROP FUNCTION hu026_fail_membership()`;
  }

  // No orphaned clinic and no membership left behind.
  assert.equal(await prisma.tenant.count(), tenantsBefore);
  const factsAfterFailure = await loadAccessFacts(userId, later, prisma);
  assert.deepEqual(factsAfterFailure?.memberships, []);

  // Subsequent valid retry produces a single complete onboarding.
  const recovered = await createOrResumeTenantOnboarding({
    userId,
    name: "Consultorio Rollback",
    timeZone: "America/Argentina/Buenos_Aires",
  });
  assert.equal(recovered.role, "OWNER");
  assert.ok(recovered.tenantId);

  assert.equal(await prisma.tenant.count(), tenantsBefore + 1);
  const factsAfterRetry = await loadAccessFacts(userId, later, prisma);
  assert.deepEqual(factsAfterRetry?.memberships, [{ tenantId: recovered.tenantId, role: "OWNER" }]);
});

async function createProvisioningFixture(key: string, name: string) {
  const email = `${key}@example.test`;
  const userId = await createVerifiedIdentity(key, email);
  const clinic = await createOrResumeTenantOnboarding({ userId, name, timeZone: "America/Montevideo" });
  return { userId, email, clinic };
}

test("Provisioning: separate clinics get same-tenant agendas and distinct profile IDs without changing the legacy default", async () => {
  const legacy = await prisma.professional.create({
    data: { tenantId: "legacy-tenant", name: "Profesional original", email: "legacy@example.test" },
  });
  assert.equal(legacy.id, 1);
  await prisma.professional.create({
    data: { id: 200, tenantId: "legacy-tenant", name: "Fixture explícito", email: "explicit@example.test" },
  });

  const a = await createProvisioningFixture("hu026-profile-a", "Consultorio A");
  const b = await createProvisioningFixture("hu026-profile-b", "Consultorio B");
  const [first, second] = await Promise.all([
    provisionOnboardedClinic({ userId: a.userId, expectedTenantId: a.clinic.tenantId, professionalName: "  Profesional A  " }),
    provisionOnboardedClinic({ userId: b.userId, expectedTenantId: b.clinic.tenantId, professionalName: "Profesional B" }),
  ]);
  assert.equal(first.tenantId, a.clinic.tenantId);
  assert.equal(second.tenantId, b.clinic.tenantId);
  assert.notEqual(first.professionalId, second.professionalId);
  assert.notEqual(first.agendaId, second.agendaId);
  assert.ok(first.professionalId > 200 && second.professionalId > 200);

  for (const [result, fixture, expectedName] of [[first, a, "Profesional A"], [second, b, "Profesional B"]] as const) {
    const primary = await resolvePrimaryAgenda(prisma, fixture.clinic.tenantId, { name: true, email: true, timezone: true });
    assert.equal(primary.scope.agendaId, result.agendaId);
    assert.equal(primary.professionalId, result.professionalId);
    assert.deepEqual(primary.professional, { name: expectedName, email: fixture.email, timezone: "America/Montevideo" });
  }
  assert.equal((await prisma.professional.findUniqueOrThrow({ where: { id: 1 } })).name, legacy.name);
});

test("Provisioning: concurrent retries reuse the same profile and primary agenda", async () => {
  const fixture = await createProvisioningFixture("hu026-profile-retry", "Consultorio Reintento Profesional");
  const input = { userId: fixture.userId, expectedTenantId: fixture.clinic.tenantId, professionalName: "Profesional Reintento" };
  const results = await Promise.all(Array.from({ length: 5 }, () => provisionOnboardedClinic(input)));
  const [first] = results;
  assert.ok(first);
  for (const result of results) assert.deepEqual(result, first);
  assert.deepEqual(await provisionOnboardedClinic(input), first);
  assert.equal(await prisma.professional.count({ where: { tenantId: fixture.clinic.tenantId } }), 1);
  assert.equal(await prisma.agenda.count({ where: { tenantId: fixture.clinic.tenantId, isPrimary: true } }), 1);
});

test("Provisioning: an agenda insert failure rolls back the professional and a retry succeeds", async () => {
  const fixture = await createProvisioningFixture("hu026-profile-rollback", "Consultorio Rollback Agenda HU-026");
  const input = { userId: fixture.userId, expectedTenantId: fixture.clinic.tenantId, professionalName: "Profesional Rollback" };
  await prisma.$executeRaw`
    CREATE FUNCTION hu026_fail_primary_agenda() RETURNS trigger AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM "Tenant" WHERE id = NEW."tenantId" AND name = 'Consultorio Rollback Agenda HU-026') THEN
        RAISE EXCEPTION 'simulated primary agenda creation failure';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql`;
  await prisma.$executeRaw`
    CREATE TRIGGER hu026_fail_primary_agenda_trg BEFORE INSERT ON "Agenda"
      FOR EACH ROW EXECUTE FUNCTION hu026_fail_primary_agenda()`;
  try {
    await assert.rejects(() => provisionOnboardedClinic(input), /simulated primary agenda creation failure/);
  } finally {
    await prisma.$executeRaw`DROP TRIGGER hu026_fail_primary_agenda_trg ON "Agenda"`;
    await prisma.$executeRaw`DROP FUNCTION hu026_fail_primary_agenda()`;
  }
  assert.equal(await prisma.professional.count({ where: { tenantId: fixture.clinic.tenantId } }), 0);
  assert.equal(await prisma.agenda.count({ where: { tenantId: fixture.clinic.tenantId } }), 0);
  const result = await provisionOnboardedClinic(input);
  assert.equal((await resolvePrimaryAgenda(prisma, fixture.clinic.tenantId, { id: true })).professionalId, result.professionalId);
});

test("Provisioning: staff cannot create a profile or agenda for the clinic", async () => {
  const fixture = await createProvisioningFixture("hu026-profile-owner", "Consultorio sin perfil");
  const staffId = await createVerifiedIdentity("hu026-profile-staff", "hu026-profile-staff@example.test");
  await prisma.tenantMembership.create({ data: { userId: staffId, tenantId: fixture.clinic.tenantId, role: "STAFF" } });

  await assert.rejects(() => provisionOnboardedClinic({ userId: staffId, expectedTenantId: fixture.clinic.tenantId, professionalName: "Staff" }), /Verified clinic owner is required/);
  assert.equal(await prisma.professional.count({ where: { tenantId: fixture.clinic.tenantId } }), 0);
  assert.equal(await prisma.agenda.count({ where: { tenantId: fixture.clinic.tenantId } }), 0);
});

test("Provisioning: refuses writes if the owner's current clinic changed since the signup step", async () => {
  const owner = await createProvisioningFixture("hu026-profile-current", "Consultorio Actual");
  const previous = await createProvisioningFixture("hu026-profile-previous", "Consultorio Previo");

  await assert.rejects(() => provisionOnboardedClinic({
    userId: owner.userId, expectedTenantId: previous.clinic.tenantId, professionalName: "Profesional",
  }), /Clinic changed during signup/);
  const clinicIds = [owner.clinic.tenantId, previous.clinic.tenantId];
  assert.equal(await prisma.professional.count({ where: { tenantId: { in: clinicIds } } }), 0);
  assert.equal(await prisma.agenda.count({ where: { tenantId: { in: clinicIds } } }), 0);
});

const TRIAL_MS = 30 * 24 * 3_600_000;
const trialFrom = (startedAt: Date) => ({ startedAt, endsAt: new Date(startedAt.getTime() + TRIAL_MS) });
const trialOf = (tenantId: string) => prisma.tenantTrial.findUnique({ where: { tenantId } });
const complete = (userId: string, tenantId: string, at: Date) =>
  provisionOnboardedClinic({ userId, expectedTenantId: tenantId, professionalName: "Profesional" }, at);
/** Canceled Mercado Pago subscription that asked for the free days of its plan. */
const trialSubscription = (userId: string, tenantId: string, externalReference: string) => ({
  tenantId, startedByUserId: userId, externalReference, planId: "plan_mensual_sandbox", mode: "SANDBOX", status: "CANCELED",
  amount: 60000, currency: "ARS", frequency: 1, frequencyUnit: "MONTHS", trialGranted: true, trialLength: 7, trialUnit: "DAYS",
} as const);

test("Trial: it starts when the registration is completed, three days later, and lasts exactly 30 x 24 hours", async () => {
  const { userId, clinic: { tenantId } } = await createProvisioningFixture("hu036-trial-start", "Consultorio Prueba");
  assert.equal(await trialOf(tenantId), null);
  assert.equal(await hasOwnPanelAccess(tenantId), false);

  await complete(userId, tenantId, new Date("2026-11-28T22:00:00.123Z"));
  assert.deepEqual(await trialOf(tenantId), {
    tenantId, usedByUserId: userId, startedAt: new Date("2026-11-28T22:00:00.123Z"), endsAt: new Date("2026-12-28T22:00:00.123Z"),
  });
  assert.equal((await prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } })).billingExemptAt, null);
  assert.equal(await hasOwnPanelAccess(tenantId), true);
});

test("Trial: concurrent and later retries start one trial and never move its dates", async () => {
  const { userId, clinic: { tenantId } } = await createProvisioningFixture("hu036-trial-retry", "Consultorio Reintento Prueba");
  const attempts = Array.from({ length: 5 }, (_, index) => new Date(now.getTime() + index * 1_000));
  await Promise.all(attempts.map((at) => complete(userId, tenantId, at)));
  const trial = await trialOf(tenantId);
  assert.ok(trial && attempts.some((at) => at.getTime() === trial.startedAt.getTime()));
  assert.deepEqual(trial, { tenantId, usedByUserId: userId, ...trialFrom(trial.startedAt) });

  await complete(userId, tenantId, trial.endsAt);
  assert.deepEqual(await prisma.tenantTrial.findMany({ where: { OR: [{ tenantId }, { usedByUserId: userId }] } }), [trial]);
});

test("Trial: a failure while starting it undoes the whole registration, and the retry starts it from zero", async () => {
  const { userId, clinic: { tenantId } } = await createProvisioningFixture("hu036-trial-rollback", "Consultorio Rollback Prueba HU-036");
  // AFTER INSERT: by then the profile, the agenda and the trial are already written.
  await prisma.$executeRaw`
    CREATE FUNCTION hu036_fail_trial() RETURNS trigger AS $$
    BEGIN
      IF EXISTS (SELECT 1 FROM "Tenant" WHERE id = NEW."tenantId" AND name = 'Consultorio Rollback Prueba HU-036') THEN
        RAISE EXCEPTION 'simulated trial creation failure';
      END IF;
      RETURN NULL;
    END;
    $$ LANGUAGE plpgsql`;
  await prisma.$executeRaw`
    CREATE TRIGGER hu036_fail_trial_trg AFTER INSERT ON "TenantTrial"
      FOR EACH ROW EXECUTE FUNCTION hu036_fail_trial()`;
  try {
    await assert.rejects(() => complete(userId, tenantId, now), /simulated trial creation failure/);
  } finally {
    await prisma.$executeRaw`DROP TRIGGER hu036_fail_trial_trg ON "TenantTrial"`;
    await prisma.$executeRaw`DROP FUNCTION hu036_fail_trial()`;
  }
  assert.equal(await trialOf(tenantId), null);
  assert.equal(await prisma.professional.count({ where: { tenantId } }), 0);
  assert.equal(await prisma.agenda.count({ where: { tenantId } }), 0);

  await complete(userId, tenantId, later);
  assert.deepEqual(await trialOf(tenantId), { tenantId, usedByUserId: userId, ...trialFrom(later) });
});

test("Trial: a Google account that used one, of Numa or of Mercado Pago, gets it already ended in another clinic", async () => {
  for (const [history, used] of [["numa", true], ["mercado-pago", true], ["abandoned-checkout", false]] as const) {
    const { userId, clinic: first } = await createProvisioningFixture(`hu036-${history}`, "Primer consultorio");
    if (history === "numa") await complete(userId, first.tenantId, now);
    else await prisma.tenantSubscription.create({
      data: { ...trialSubscription(userId, first.tenantId, history), authorizedAt: history === "mercado-pago" ? now : null },
    });
    const firstTrial = await trialOf(first.tenantId);
    assert.equal(await hasUsedTrial(prisma, { userId }), used);

    // Only an account without a clinic can sign up again.
    await prisma.tenantMembership.delete({ where: { tenantId_userId: { tenantId: first.tenantId, userId } } });
    const { tenantId } = await createOrResumeTenantOnboarding({ userId, name: "Otro consultorio", timeZone: "America/Montevideo" });
    assert.notEqual(tenantId, first.tenantId);
    await complete(userId, tenantId, later);
    assert.deepEqual(await trialOf(tenantId), used
      ? { tenantId, usedByUserId: null, startedAt: later, endsAt: later }
      : { tenantId, usedByUserId: userId, ...trialFrom(later) });
    assert.deepEqual(await trialOf(first.tenantId), firstTrial);
  }
});

test("Trial: a Mercado Pago trial of the clinic counts even if another person authorized it", async () => {
  const { userId, clinic: { tenantId } } = await createProvisioningFixture("hu036-clinic-mp", "Consultorio con prueba MP");
  const other = await createVerifiedIdentity("hu036-clinic-mp-other", "hu036-clinic-mp-other@example.test");
  await prisma.tenantSubscription.create({ data: { ...trialSubscription(other, tenantId, "hu036-clinic-mp"), authorizedAt: now } });
  await complete(userId, tenantId, later);
  assert.deepEqual(await trialOf(tenantId), { tenantId, usedByUserId: null, startedAt: later, endsAt: later });
});

test("Trial: the database itself refuses a second trial, a backwards window and an invalid extension or deferral", async () => {
  const { userId, clinic: { tenantId } } = await createProvisioningFixture("hu036-trial-checks", "Consultorio con prueba");
  const other = await createProvisioningFixture("hu036-trial-none", "Consultorio sin prueba");
  await complete(userId, tenantId, now);
  const trial = { tenantId: other.clinic.tenantId, ...trialFrom(now) };
  await assert.rejects(prisma.tenantTrial.create({ data: { ...trial, tenantId } }), /`tenantId`/);
  await assert.rejects(prisma.tenantTrial.create({ data: { ...trial, usedByUserId: userId } }), /`usedByUserId`/);
  await assert.rejects(prisma.tenantTrial.create({ data: { ...trial, startedAt: later, endsAt: now } }), /TenantTrial_window/);

  const extension = { tenantId, actorUserId: other.userId, previousEndsAt: now, newEndsAt: later, reason: "Pedido de la titular" };
  await assert.rejects(prisma.tenantTrialExtension.create({ data: { ...extension, newEndsAt: now } }), /TenantTrialExtension_forward/);
  await assert.rejects(prisma.tenantTrialExtension.create({ data: { ...extension, reason: "  no  " } }), /TenantTrialExtension_reason/);

  const deferred = { ...trialSubscription(userId, tenantId, "hu036-deferred"), firstChargeNotBefore: later };
  for (const invalid of [{ trialGranted: false }, { trialUnit: "MONTHS" }, { trialGranted: false, trialLength: null, trialUnit: null }] as const) {
    await assert.rejects(prisma.tenantSubscription.create({ data: { ...deferred, ...invalid } }), /TenantSubscription_deferred_charge_days/);
  }
  await prisma.tenantSubscription.create({ data: deferred });
});

test("Backfill: clinics registered before the trial are exempt; an unfinished one starts its trial when it completes", async () => {
  const before = ["before-registered", "before-secondary", "before-unfinished", "legacy-tenant"];
  const exempt = () => prisma.tenant.findMany({ where: { billingExemptAt: { not: null } }, orderBy: { id: "asc" }, select: { id: true } });
  assert.deepEqual(await exempt(), [{ id: "before-registered" }, { id: "legacy-tenant" }]);
  assert.equal(await prisma.tenantTrial.count({ where: { tenantId: { in: before } } }), 0);
  assert.deepEqual(await Promise.all(before.map(hasOwnPanelAccess)), [true, false, false, true]);

  // Sending the form again does not turn an exempt clinic into one on trial.
  await complete("owner-registered", "before-registered", later);
  await complete("owner-unfinished", "before-unfinished", later);
  assert.deepEqual(await prisma.tenantTrial.findMany({ where: { tenantId: { in: before } } }), [
    { tenantId: "before-unfinished", usedByUserId: "owner-unfinished", ...trialFrom(later) },
  ]);
  assert.deepEqual(await exempt(), [{ id: "before-registered" }, { id: "legacy-tenant" }]);

  // Deploy check (SDD §9, query 1): no registered clinic of this database is left without an exemption or a trial.
  assert.deepEqual(await prisma.$queryRaw`
    SELECT t.id FROM "Tenant" t
     WHERE t."billingExemptAt" IS NULL
       AND EXISTS (SELECT 1 FROM "Agenda" a WHERE a."tenantId" = t.id AND a."isPrimary")
       AND NOT EXISTS (SELECT 1 FROM "TenantTrial" x WHERE x."tenantId" = t.id)`, []);
});
