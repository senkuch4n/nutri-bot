// Run via packages/db/scripts/test-hu027-local-load.sh, never with the application database.
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { basename } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";

const tenants = ["hu027-load-a", "hu027-load-b"] as const;
const jid = "12025550100@s.whatsapp.net";
const windowMs = 7_000;
const sendsPerSession = 4;
type Identity = { tenantId: string; sessionKey: string };
type Delivery = { tenantId: string; jid: string; body: string };
type Usage = { cpuMicros: number; maxRssKiB: number; groupCpuMicros: number; groupPeakBytes: number; groupBytes: number };
type Event = ({ type: "send" } & Delivery) | { type: "open" | "cut"; tenantId: string }
  | ({ type: "sample"; id: string } & Usage);
type Command = { type: "cut"; tenantId: string } | { type: "sample"; id: string } | { type: "stop" };

function disposableUrl() {
  const nonce = process.env.HU027_DISPOSABLE_NONCE ?? "";
  assert.match(nonce, /^[a-f\d]{32}$/, "Use the disposable PostgreSQL launcher");
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.protocol, "postgresql:");
  assert.equal(url.hostname, "127.0.0.1");
  assert.ok(url.port);
  assert.equal(url.pathname, `/hu027_load_${nonce}`);
  return url;
}

function cgroup(file: string) {
  return readFileSync(`/sys/fs/cgroup/${file}`, "utf8").trim();
}

function assertLimits() {
  const [quota, period] = cgroup("cpu.max").split(/\s+/).map(Number);
  assert.ok(quota > 0 && quota === period, "Expected a one-CPU cgroup");
  assert.equal(cgroup("memory.max"), "805306368");
  assert.equal(cgroup("memory.swap.max"), "0");
}

function usage(): Usage {
  const { userCPUTime, systemCPUTime, maxRSS } = process.resourceUsage();
  const usageMicros = cgroup("cpu.stat").match(/^usage_usec (\d+)$/m)?.[1];
  assert.ok(usageMicros);
  return { cpuMicros: userCPUTime + systemCPUTime, maxRssKiB: maxRSS, groupCpuMicros: Number(usageMicros),
    groupPeakBytes: Number(cgroup("memory.peak")), groupBytes: Number(cgroup("memory.current")) };
}

async function bot(db: PrismaClient) {
  assert.ok(process.send);
  const report = (event: Event) => process.send!(event);
  const rows = await db.botStatus.findMany({ where: { tenantId: { in: [...tenants] } } });
  const owners = new Map(rows.flatMap(({ tenantId, sessionKey }) => tenantId && sessionKey ? [[sessionKey, tenantId] as const] : []));
  const cut = new Set<string>();
  const sockets = new Map<string, () => Promise<unknown>>();
  const fake = {
    async auth(dir: string) {
      return { state: { creds: { sessionKey: basename(dir) }, keys: {} }, saveCreds: async () => {} };
    },
    socket({ auth }: { auth: { creds: { sessionKey: string } } }) {
      const tenantId = owners.get(auth.creds.sessionKey);
      assert.ok(tenantId, "Unexpected session in local diagnostic");
      return {
        ev: {
          on(name: string, handler: (event: { connection: string }) => Promise<unknown>) {
            if (name !== "connection.update") return;
            sockets.set(tenantId, () => handler({ connection: "close" }));
            if (!cut.has(tenantId)) setImmediate(async () => {
              await handler({ connection: "open" });
              report({ type: "open", tenantId });
            });
          },
        },
        end() { sockets.delete(tenantId); },
        async presenceSubscribe() {},
        async sendPresenceUpdate() {},
        async sendMessage(to: string, payload: { text: string }) {
          report({ type: "send", tenantId, jid: to, body: payload.text });
        },
      };
    },
  };
  // Only the transport SDK is replaced. Real WhatsApp adapter, reconciler and
  // outbox share the same real Prisma client; the live SDK is never imported.
  Object.assign(globalThis, { prisma: db, hu027FakeBaileys: fake });
  const fakeModule = `data:text/javascript,${encodeURIComponent(`
    const fake = globalThis.hu027FakeBaileys;
    export default fake.socket;
    export const useMultiFileAuthState = fake.auth;
    export const fetchLatestBaileysVersion = async () => ({ version: [2, 3000, 0] });
    export const DisconnectReason = { loggedOut: 401 };
    export const normalizeMessageContent = (message) => message;
  `)}`;
  registerHooks({ resolve: (specifier, context, next) => specifier === "@whiskeysockets/baileys"
    ? { url: fakeModule, shortCircuit: true }
    : next(specifier, context) });
  const { startWhatsAppSessions } = await import("../src/whatsapp-sessions");
  const stop = startWhatsAppSessions(async () => {});
  try {
    await new Promise<void>((resolve, reject) => {
      process.once("disconnect", resolve);
      process.on("message", async (command: Command) => {
        try {
          if (command.type === "stop") {
            resolve();
          } else if (command.type === "cut") {
            const disconnect = sockets.get(command.tenantId);
            assert.ok(disconnect);
            // A synthetic link outage persists through reconnect attempts in
            // this process. A fresh process gets restored links for both.
            cut.add(command.tenantId);
            await disconnect();
            report({ type: "cut", tenantId: command.tenantId });
          } else {
            report({ type: "sample", id: command.id, ...usage() });
          }
        } catch (error) { reject(error); }
      });
    });
  } finally {
    stop();
  }
}

function launch() {
  const child = fork(fileURLToPath(import.meta.url), ["bot"], {
    execArgv: [...process.execArgv, "--max-old-space-size=256"], stdio: ["ignore", "inherit", "inherit", "ipc"],
  });
  const events: Event[] = [];
  let exit: string | undefined;
  child.on("message", (event) => events.push(event as Event));
  child.on("error", (error) => { exit = String(error); });
  const closed = new Promise<void>((resolve) => child.once("close", (code, signal) => {
    exit = `${code ?? signal}`;
    resolve();
  }));
  return { child, events, closed, exit: () => exit };
}
type Probe = ReturnType<typeof launch>;
async function waitFor<T>(probe: Probe, label: string, read: () => T | undefined | Promise<T | undefined>) {
  const deadline = performance.now() + 12_000;
  for (;;) {
    assert.equal(probe.exit(), undefined, `Bot exited before ${label}`);
    assert.ok(performance.now() < deadline, `Timed out: ${label}; events=${JSON.stringify(probe.events)}`);
    const value = await read();
    if (value !== undefined) return value;
    await delay(25);
  }
}

async function sample(probe: Probe, id: string) {
  probe.child.send({ type: "sample", id } satisfies Command);
  return waitFor(probe, id, () => probe.events.find((event): event is Extract<Event, { type: "sample" }> => event.type === "sample" && event.id === id));
}

async function stop(probe: Probe, crash = false) {
  if (probe.exit() === undefined && probe.child.connected) {
    if (crash) probe.child.kill("SIGKILL");
    else probe.child.send({ type: "stop" } satisfies Command);
  }
  const watchdog = setTimeout(() => probe.child.kill("SIGKILL"), 2_000);
  try {
    await Promise.race([probe.closed, delay(3_000).then(() => assert.fail("Bot did not close after stop"))]);
  } finally { clearTimeout(watchdog); }
  assert.equal(probe.exit(), crash ? "SIGKILL" : "0");
}

async function coordinate(db: PrismaClient) {
  assert.equal(await db.outboundMessage.count(), 0);
  assert.equal(await db.botStatus.count(), 0);
  const fixtures: Identity[] = [];
  for (const [index, tenantId] of tenants.entries()) {
    const professionalId = 270270 + index;
    await db.tenant.create({ data: { id: tenantId } });
    await db.professional.create({ data: {
      id: professionalId, tenantId, name: tenantId, email: `${tenantId}@example.test`, timezone: "UTC",
    } });
    await db.agenda.create({ data: { tenantId, professionalId, isPrimary: true } });
    fixtures.push({ tenantId, sessionKey: randomUUID() });
  }
  Object.assign(globalThis, { prisma: db });
  const { enqueueMessage } = await import("@nutri-bot/db/domain/outbox");
  const expected: Delivery[] = [];
  const probes: Probe[] = [];
  function start() {
    const probe = launch();
    probes.push(probe);
    return probe;
  }
  async function enqueue(tenantId: string, phase: string, count: number) {
    for (let i = 0; i < count; i++) {
      const body = `${phase}/${tenantId}/${i}`;
      assert.equal(await enqueueMessage({ tenantId }, { toJid: jid, body, kind: "AD_HOC" }), true);
      expected.push({ tenantId, jid, body });
    }
  }
  async function open(probe: Probe, identities: Identity[]) {
    await waitFor(probe, "requested sessions to open", async () => {
      const rows = await db.botStatus.findMany({ where: { connected: true }, select: { tenantId: true, sessionKey: true } });
      return identities.every(({ tenantId, sessionKey }) => rows.some((row) => row.tenantId === tenantId && row.sessionKey === sessionKey)
        && probe.events.some((event) => event.type === "open" && event.tenantId === tenantId)) ? true : undefined;
    });
    assert.deepEqual(probe.events.filter((event) => event.type === "open").map(({ tenantId }) => tenantId).sort(),
      identities.map(({ tenantId }) => tenantId).sort());
  }
  const rowsFor = (phase: string) => db.outboundMessage.findMany({ where: { body: { startsWith: `${phase}/` } } });
  async function sent(probe: Probe, phase: string, count: number) {
    return waitFor(probe, `${count} committed sends (${phase})`, async () => {
      const rows = await rowsFor(phase);
      return rows.filter(({ status }) => status === "SENT").length === count ? rows : undefined;
    });
  }
  function assertDeliveries(probes: Probe[], deliveries: Delivery[]) {
    const actual = probes.flatMap(({ events }) => events.flatMap((event) => event.type === "send"
      ? [{ tenantId: event.tenantId, jid: event.jid, body: event.body }] : []));
    const sorted = (rows: Delivery[]) => rows.sort((a, b) => a.body.localeCompare(b.body));
    assert.deepEqual(sorted(actual), sorted([...deliveries]));
  }

  try {
    await db.botStatus.createMany({ data: fixtures.slice(0, 1) });
    for (const count of [1, 2]) {
      const phase = `load-${count}`;
      const active = fixtures.slice(0, count);
      const probe = start();
      await open(probe, active);
      const initial = await sample(probe, "start");
      const began = performance.now();
      await Promise.all(active.map(({ tenantId }) => enqueue(tenantId, phase, sendsPerSession)));
      await delay(Math.max(0, windowMs - (performance.now() - began)));
      const end = await sample(probe, "end");
      const elapsedMs = Math.round(performance.now() - began);
      const rows = await rowsFor(phase);
      assert.equal(rows.length, count * sendsPerSession);
      const perTenant = active.map(({ tenantId }) => {
        const delays = rows.filter((row) => row.tenantId === tenantId).map((row) => {
          assert.equal(row.status, "SENT");
          assert.equal(row.attempts, 1);
          assert.ok(row.sentAt);
          return row.sentAt.getTime() - row.createdAt.getTime();
        }).sort((a, b) => a - b);
        assert.equal(delays.length, sendsPerSession);
        return { tenantId, sent: delays.length, queueDelayMs: delays };
      });
      if (count === 1) {
        await stop(probe);
        assertDeliveries([probe], expected);
        await db.botStatus.createMany({ data: fixtures.slice(1) });
      }
      const cpuMs = (end.cpuMicros - initial.cpuMicros) / 1000;
      console.log(JSON.stringify({ phase, pid: probe.child.pid, elapsedMs, cpuMs,
        meanCpuPercent: +(100 * cpuMs / elapsedMs).toFixed(2), peakRssMiB: +(end.maxRssKiB / 1024).toFixed(2),
        cgroupCpuMs: (end.groupCpuMicros - initial.groupCpuMicros) / 1000,
        cgroupMemoryBytesStart: initial.groupBytes, cgroupMemoryBytesEnd: end.groupBytes,
        cgroupLifetimePeakBytes: end.groupPeakBytes, perTenant }));
    }

    const before = probes[1];
    const [a, b] = tenants;
    before.child.send({ type: "cut", tenantId: a } satisfies Command);
    await waitFor(before, "A transport cut", () => before.events.find((event) => event.type === "cut" && event.tenantId === a));
    await enqueue(a, "offline", 1);
    await enqueue(b, "offline", 1);
    const blocked = await sent(before, "offline", 1);
    const aRow = blocked.find((row) => row.tenantId === a);
    const bRow = blocked.find((row) => row.tenantId === b);
    assert.ok(aRow && bRow);
    assert.deepEqual([aRow.status, aRow.attempts, aRow.sentAt, aRow.lastError], ["PENDING", 0, null, null]);
    assert.deepEqual([bRow.status, bRow.attempts, bRow.lastError], ["SENT", 1, null]);
    const disconnected = await db.botStatus.findMany({ orderBy: { tenantId: "asc" }, select: { tenantId: true, connected: true } });
    assert.deepEqual(disconnected, [{ tenantId: a, connected: false }, { tenantId: b, connected: true }]);
    const offlineA = `offline/${a}/0`;
    assertDeliveries(probes, expected.filter(({ body }) => body !== offlineA));
    console.log(JSON.stringify({ phase: "cut", aPending: 1, aAttempts: 0, bSent: 1, bAttempts: 1 }));

    await stop(before, true);
    const restarted = start();
    assert.notEqual(restarted.child.pid, before.child.pid);
    await open(restarted, fixtures);
    await sent(restarted, "offline", 2);
    assert.deepEqual(await db.outboundMessage.findUniqueOrThrow({ where: { id: bRow.id } }), bRow);
    await enqueue(a, "restart", 1);
    await enqueue(b, "restart", 1);
    await sent(restarted, "restart", 2);
    await stop(restarted);
    assertDeliveries(probes, expected);
    const final = await db.outboundMessage.findMany();
    assert.equal(final.length, expected.length);
    for (const row of final) {
      assert.deepEqual([row.status, row.attempts, row.lastError], ["SENT", 1, null]);
      assert.ok(row.sentAt);
    }
    console.log(JSON.stringify({ phase: "restart", oldPid: before.child.pid, newPid: restarted.child.pid,
      recoveredSessions: 2, recoveredPending: 1, newSends: 2, totalSends: final.length, duplicateSends: 0, crossedSends: 0 }));
  } finally {
    for (const probe of probes) if (probe.exit() === undefined) probe.child.kill("SIGKILL");
    await Promise.all(probes.map(({ closed }) => closed));
  }
}

async function main() {
  const url = disposableUrl();
  assertLimits();
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasourceUrl: url.href });
  try {
    const [server] = await db.$queryRaw<{ db: string; version: number }[]>`
      SELECT current_database()::text AS db, current_setting('server_version_num')::int AS version`;
    assert.equal(server?.db, url.pathname.slice(1));
    assert.equal(Math.floor((server?.version ?? 0) / 10000), 16);
    if (process.argv[2] === "bot") await bot(db);
    else {
      assert.equal(process.argv[2], undefined);
      await coordinate(db);
    }
  } finally {
    await db.$disconnect();
    if (process.connected) process.disconnect?.();
  }
}

// Keep an unresolved IPC or engine operation from silently ending the probe.
const deadline = setTimeout(() => { console.error("Local load harness exceeded its 60s deadline"); process.exit(1); }, 60_000);
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => clearTimeout(deadline));
