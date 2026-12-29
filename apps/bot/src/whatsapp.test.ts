// HU-025b2: registrar el estado del bot (BotStatus) nunca corta la conexión ni la reconexión.
// Baileys, la base y el tenant están mockeados: no hay WhatsApp real ni Postgres.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: {} as Record<string, (u: unknown) => Promise<void>>,
  makeWASocket: vi.fn(),
  upsert: vi.fn(),
  updateMany: vi.fn(),
  end: vi.fn(),
  tenant: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  handleText: vi.fn(),
  handleMedia: vi.fn(),
  sendMessage: vi.fn(),
  presence: vi.fn(),
  authDir: "/tmp/no-se-usa",
  useAuth: vi.fn(),
  renderQr: vi.fn(),
  encodeQr: vi.fn(),
}));

vi.mock("@whiskeysockets/baileys", () => ({
  default: mocks.makeWASocket,
  DisconnectReason: { loggedOut: 401 },
  fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 0] }),
  fetchLatestWaWebVersion: async () => ({ version: [2, 3000, 0], isLatest: true }),
  normalizeMessageContent: (m: unknown) => m,
  useMultiFileAuthState: mocks.useAuth,
}));
vi.mock("pino", () => ({ default: () => ({}) }));
vi.mock("qrcode-terminal", () => ({ default: { generate: mocks.renderQr } }));
vi.mock("qrcode", () => ({ default: { toDataURL: mocks.encodeQr } }));
vi.mock("@nutri-bot/db", () => ({ prisma: { botStatus: { upsert: mocks.upsert, updateMany: mocks.updateMany } } }));
vi.mock("./env", () => ({ env: { get authDir() { return mocks.authDir; } } }));
vi.mock("./logger", () => ({ logger: { warn: mocks.warn, info: mocks.info, error: mocks.error, debug: mocks.debug } }));
vi.mock("./tenant", () => ({ getConversationTenant: mocks.tenant }));
vi.mock("./conversation", () => ({ handleIncoming: mocks.handleText, handleIncomingMedia: mocks.handleMedia }));

import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { startWhatsApp, type WhatsAppConnection } from "./whatsapp";
import { receiveMedia, receiveText } from "./whatsapp-conversation";

const close = { connection: "close", lastDisconnect: { error: { output: { statusCode: 500 } } } };

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  mocks.handlers = {};
  mocks.makeWASocket.mockImplementation(() => ({
    ev: { on: (event: string, fn: (u: unknown) => Promise<void>) => { mocks.handlers[event] = fn; } },
    end: mocks.end,
  }));
  mocks.useAuth.mockResolvedValue({ state: {}, saveCreds: vi.fn() });
  mocks.encodeQr.mockImplementation(async (qr: string) => `data:image/png;base64,${qr}`);
  mocks.tenant.mockResolvedValue({ tenantId: "legacy-tenant" });
  mocks.upsert.mockResolvedValue({});
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

afterEach(() => {
  vi.useRealTimers();
});

async function connectionUpdate(u: unknown) {
  await mocks.handlers["connection.update"]!(u);
}

describe("receiving WhatsApp connection", () => {
  it("passes the bound tenant to text and media callbacks for the same sender on two sockets", async () => {
    const text = vi.fn();
    const media = vi.fn();
    const jid = "5491100000000@s.whatsapp.net";
    await startWhatsApp(text, media, { tenantId: "a" });
    const receiveA = mocks.handlers["messages.upsert"]!;
    await startWhatsApp(text, media, { tenantId: "b" });
    const receiveB = mocks.handlers["messages.upsert"]!;
    for (const receive of [receiveA, receiveB]) {
      await receive({ type: "notify", messages: [
        { key: { remoteJid: jid }, message: { conversation: "Hola" } },
        { key: { remoteJid: jid }, message: { imageMessage: {} } },
      ] });
    }
    expect(text.mock.calls).toEqual([
      [jid, "Hola", expect.objectContaining({ tenantId: "a" })],
      [jid, "Hola", expect.objectContaining({ tenantId: "b" })],
    ]);
    expect(media.mock.calls).toEqual([
      [jid, expect.objectContaining({ tenantId: "a" })],
      [jid, expect.objectContaining({ tenantId: "b" })],
    ]);
  });
});

describe("identidad y chat de quien escribe", () => {
  const lid = "93127792677049@lid";
  const phone = "5493515552345@s.whatsapp.net";
  const fromLid = { remoteJid: lid, senderPn: "5493515552345:12@s.whatsapp.net" };
  const fromLidWithoutNumber = { remoteJid: lid };
  const fromPhone = { remoteJid: phone, senderLid: lid };
  const hello = { conversation: "Hola" };
  const undecryptable = { messageStubType: 2 }; // CIPHERTEXT: llega la clave, sin contenido
  const text = (to: WhatsAppConnection) => to.sendText(phone, "Aviso");

  beforeEach(() => {
    mocks.makeWASocket.mockImplementation(() => ({
      ev: { on: (event: string, fn: (u: unknown) => Promise<void>) => { mocks.handlers[event] = fn; } },
      end: mocks.end,
      presenceSubscribe: async (jid: string) => { mocks.presence(jid); },
      sendPresenceUpdate: async (_state: string, jid: string) => { mocks.presence(jid); },
      sendMessage: mocks.sendMessage,
    }));
    mocks.handleText.mockImplementation(async (_jid, _text, send) => send("Respuesta"));
    mocks.handleMedia.mockImplementation(async (_jid, send) => send("Solo texto"));
  });

  /** Espera un trabajo que manda textos: cada uno tarda 600 ms ("escribiendo…"). */
  async function settle(work: Promise<unknown>) {
    await vi.advanceTimersByTimeAsync(5000);
    await work;
  }

  /** Conexión de un consultorio. Lo que entra llega a la conversación por el camino real (receiveText y
   *  receiveMedia); `send` usa la misma conexión que recibe el outbox (workers.ts). */
  async function open(tenantId = "a", managed = true) {
    let outbox: WhatsAppConnection | undefined;
    let handlers = mocks.handlers;
    async function link() {
      handlers = { ...mocks.handlers };
      await handlers["connection.update"]!({ connection: "open" });
    }
    const binding = await startWhatsApp(receiveText, receiveMedia, { tenantId, authDir: `/synthetic/${tenantId}` }, managed ? {
      sessionKey: `key-${tenantId}`, signal: new AbortController().signal, isDesired: async () => true,
      onOpen: (connection) => { outbox = connection; }, onClose: vi.fn(),
    } : undefined);
    if (!managed) outbox = binding;
    await link();
    /** Los eventos llegan juntos, sin esperar a que termine el anterior. */
    const upsert = (...events: Record<string, unknown>[]) =>
      settle(Promise.all(events.map((event) => handlers["messages.upsert"]!(event))));
    return {
      upsert,
      receive: (...messages: unknown[]) => upsert({ type: "notify", messages }),
      send: (deliver: (to: WhatsAppConnection) => Promise<void>) => settle(deliver(outbox!)),
      async reconnect(beforeReady?: () => Promise<void>) {
        await handlers["connection.update"]!(close);
        await vi.advanceTimersByTimeAsync(3000);
        handlers = { ...mocks.handlers };
        await beforeReady?.();
        await link();
      },
    };
  }

  /** Con qué identidades habló la conversación desde la última vez que se preguntó. */
  function people() {
    const calls = [...mocks.handleText.mock.calls, ...mocks.handleMedia.mock.calls];
    mocks.handleText.mockClear();
    mocks.handleMedia.mockClear();
    return calls.map(([jid]) => jid);
  }

  /** A qué chats se mandó algo desde la última vez que se preguntó, "escribiendo…" incluido. */
  function destinations() {
    const calls = [...mocks.sendMessage.mock.calls, ...mocks.presence.mock.calls];
    mocks.sendMessage.mockClear();
    mocks.presence.mockClear();
    return [...new Set(calls.map(([jid]) => jid))];
  }

  describe.each([["administrada", true], ["sin administrar", false]])("conexión %s", (_kind, managed) => {
    it.each([
      ["@lid con senderPn es el teléfono", fromLid, phone],
      ["@lid sin senderPn queda igual", fromLidWithoutNumber, lid],
      ["con el teléfono queda igual", fromPhone, phone],
    ])("para la conversación, un chat %s; la respuesta vuelve al chat del que vino", async (_case, key, jid) => {
      const clinic = await open("a", managed);
      await clinic.receive({ key, message: hello });
      expect(mocks.handleText.mock.calls.map(([from, body]) => [from, body])).toEqual([[jid, "Hola"]]);
      expect(mocks.sendMessage.mock.calls).toEqual([[key.remoteJid, { text: "Respuesta" }]]);
      expect(destinations()).toEqual([key.remoteJid]);
      await clinic.receive({ key, message: { audioMessage: {} } });
      expect(mocks.handleMedia.mock.calls.map(([from]) => from)).toEqual([jid]);
      expect(mocks.sendMessage.mock.calls).toEqual([[key.remoteJid, { text: "Solo texto" }]]);
      expect(destinations()).toEqual([key.remoteJid]);
    });

    it.each<[string, (to: WhatsAppConnection) => Promise<void>]>([
      ["un texto", text],
      ["un documento", (to) => to.sendDocument(phone, Buffer.from("pdf"), "plan.pdf")],
      ['"escribiendo…"', (to) => to.sendTyping(phone)],
    ])("outbox: %s va al teléfono hasta que la persona escribe; después, al último chat que usó", async (_case, deliver) => {
      const clinic = await open("a", managed);
      await clinic.send(deliver);
      expect(destinations()).toEqual([phone]);
      for (const key of [fromLid, fromPhone, fromLid]) {
        await clinic.receive({ key, message: hello });
        destinations();
        await clinic.send(deliver);
        expect(destinations()).toEqual([key.remoteJid]);
      }
    });
  });

  it("un mensaje que no se pudo descifrar ya dice quién es: su copia recuperada, sin senderPn, es la misma persona", async () => {
    const clinic = await open();
    await clinic.receive({ key: fromLid, ...undecryptable });
    expect(people()).toEqual([]);
    await clinic.upsert({ type: "notify", requestId: "pedido", messages: [{ key: fromLidWithoutNumber, message: hello }] });
    expect(people()).toEqual([phone]);
    expect(destinations()).toEqual([lid]);
  });

  it("una copia recuperada no cambia el chat: puede venir con el teléfono aunque la persona usó el @lid", async () => {
    const clinic = await open();
    await clinic.receive({ key: fromLid, ...undecryptable });
    await clinic.upsert({ type: "notify", requestId: "pedido", messages: [{ key: { remoteJid: phone }, message: hello }] });
    expect(people()).toEqual([phone]);
    expect(destinations()).toEqual([lid]);
  });

  it("la copia recuperada sin requestId (buffer de Baileys) tampoco cambia el chat", async () => {
    const clinic = await open();
    await clinic.receive({ key: { ...fromLid, id: "m1" }, ...undecryptable });
    await clinic.receive({ key: { remoteJid: phone, id: "m1" }, message: hello });
    expect(people()).toEqual([phone]);
    expect(destinations()).toEqual([lid]);
  });

  it("la copia recuperada de un mensaje de antes de un reinicio no cambia el chat", async () => {
    const clinic = await open();
    await clinic.receive({ key: { ...fromLid, id: "m2" }, message: hello });
    destinations();
    await clinic.upsert({ type: "notify", requestId: "pedido", messages: [{ key: { remoteJid: phone, id: "m1" }, message: hello }] });
    expect(people()).toEqual([phone, phone]);
    expect(destinations()).toEqual([lid]);
  });

  it("cada mensaje enseña una sola vez: el reenvío tardío de uno viejo se atiende, pero no deshace el cambio de chat", async () => {
    const clinic = await open();
    await clinic.receive({ key: { ...fromLid, id: "m1" }, ...undecryptable });
    await clinic.receive({ key: { ...fromPhone, id: "m2" }, message: hello });
    await clinic.receive({ key: { ...fromLid, id: "m1" }, message: hello });
    expect(people()).toEqual([phone, phone]);
    destinations();
    await clinic.send(text);
    expect(destinations()).toEqual([phone]);
  });

  // Lo que Baileys entrega con la clave de una persona sin que ella haya escrito.
  it.each([
    ["una llamada perdida", { messageStubType: 40 }],
    ["una videollamada perdida", { messageStubType: 41 }],
    ["una llamada grupal", { message: { call: {} } }],
    ["un mensaje borrado", { messageStubType: 1 }],
    ["una clave sin contenido", {}],
  ])("%s no cambia el chat", async (_case, notice) => {
    const clinic = await open();
    await clinic.receive({ key: { ...fromLid, id: "m1" }, message: hello });
    await clinic.receive({ key: { remoteJid: phone, id: "aviso" }, ...notice });
    destinations();
    await clinic.send(text);
    expect(destinations()).toEqual([lid]);
  });

  describe.each([
    ["un texto", { conversation: "sí" }],
    ["un adjunto", { audioMessage: {} }],
  ])("%s que llega dos veces se atiende una sola", (_kind, message) => {
    const sent = { key: { ...fromLid, id: "m1" }, message };

    it.each([
      ["el @lid", fromLidWithoutNumber],
      ["el teléfono", { remoteJid: phone }],
    ])("no se descifró, la copia recuperada trae %s y después llega el reenvío", async (_case, copy) => {
      const clinic = await open();
      await clinic.receive({ key: sent.key, ...undecryptable });
      await clinic.upsert({ type: "notify", requestId: "pedido", messages: [{ key: { ...copy, id: "m1" }, message }] });
      await clinic.receive(sent);
      expect(people()).toEqual([phone]);
      expect(mocks.sendMessage).toHaveBeenCalledTimes(1);
      expect(destinations()).toEqual([lid]);
    });

    it("las dos copias llegan juntas", async () => {
      const clinic = await open();
      const event = { type: "notify", messages: [sent] };
      await clinic.upsert(event, event);
      expect(people()).toEqual([phone]);
      expect(mocks.sendMessage).toHaveBeenCalledTimes(1);
    });

    it("la segunda llega después de una reconexión", async () => {
      const clinic = await open();
      await clinic.receive(sent);
      await clinic.reconnect();
      await clinic.receive(sent);
      expect(people()).toEqual([phone]);
    });

    it("una copia salteada porque la conexión no estaba lista no tapa a la buena", async () => {
      const clinic = await open();
      await clinic.reconnect(() => clinic.receive(sent));
      expect(people()).toEqual([]);
      await clinic.receive(sent);
      expect(people()).toEqual([phone]);
    });

    it("se atiende otro mensaje con el mismo contenido, y el mismo id en otro chat o en otro consultorio", async () => {
      const otherPhone = "5491122223333@s.whatsapp.net";
      const a = await open("a");
      const b = await open("b");
      await a.receive(sent, { key: { ...fromLid, id: "m2" }, message }, { key: { remoteJid: otherPhone, id: "m1" }, message });
      await b.receive(sent);
      expect(people()).toEqual([phone, phone, otherPhone, phone]);
    });
  });

  it("recuerda los últimos 1000 mensajes atendidos y olvida primero el más viejo", async () => {
    mocks.handleText.mockResolvedValue(undefined);
    const clinic = await open();
    const numbered = (n: number) => ({ key: { ...fromLid, id: `m${n}` }, message: { conversation: `Mensaje ${n}` } });
    await clinic.receive(...Array.from({ length: 1001 }, (_, n) => numbered(n)));
    expect(people()).toHaveLength(1001);
    await clinic.receive(numbered(1), numbered(1000), numbered(0));
    expect(mocks.handleText.mock.calls.map(([, text]) => text)).toEqual(["Mensaje 0"]);
  });

  it("aprende de todo el evento antes de atenderlo: la copia sin senderPn puede venir primera", async () => {
    const clinic = await open();
    await clinic.receive({ key: fromLidWithoutNumber, message: hello }, { key: fromLid, message: hello });
    expect(people()).toEqual([phone, phone]);
  });

  it("lo que llegó con el bot desconectado no se atiende, como hoy, pero enseña el chat", async () => {
    const clinic = await open();
    await clinic.upsert({ type: "append", messages: [{ key: fromLid, message: hello }] });
    expect(people()).toEqual([]);
    await clinic.send(text);
    expect(destinations()).toEqual([lid]);
  });

  it("dos consultorios con la misma persona no comparten lo aprendido", async () => {
    const a = await open("a");
    const b = await open("b");
    await a.receive({ key: fromLid, message: hello });
    await b.receive({ key: fromLidWithoutNumber, message: hello });
    expect(people()).toEqual([phone, lid]);
    destinations();
    await b.send(text);
    expect(destinations()).toEqual([phone]);
    await a.send(text);
    expect(destinations()).toEqual([lid]);
  });

  it("una reconexión del socket conserva lo aprendido", async () => {
    const clinic = await open();
    await clinic.receive({ key: fromLid, message: hello });
    await clinic.reconnect();
    expect(mocks.makeWASocket).toHaveBeenCalledTimes(2);
    people();
    destinations();
    await clinic.send(text);
    expect(destinations()).toEqual([lid]);
    await clinic.receive({ key: fromLidWithoutNumber, message: hello });
    expect(people()).toEqual([phone]);
  });

  it("un reinicio lo pierde: se escribe al teléfono y un @lid sin senderPn queda igual, como hoy", async () => {
    const before = await open();
    await before.receive({ key: fromLid, message: hello });
    const clinic = await open();
    people();
    destinations();
    await clinic.send(text);
    expect(destinations()).toEqual([phone]);
    await clinic.receive({ key: fromLidWithoutNumber, message: hello });
    expect(people()).toEqual([lid]);
  });

  it("si el mismo @lid trae otro teléfono, manda el último y lo que es para el anterior no va a ese chat", async () => {
    const newPhone = "5491122223333@s.whatsapp.net";
    const clinic = await open();
    await clinic.receive({ key: fromLid, message: hello });
    await clinic.receive({ key: { remoteJid: lid, senderPn: newPhone }, message: hello });
    await clinic.receive({ key: fromLidWithoutNumber, message: hello });
    expect(people()).toEqual([phone, newPhone, newPhone]);
    destinations();
    await clinic.send((to) => to.sendText(newPhone, "Aviso"));
    expect(destinations()).toEqual([lid]);
    await clinic.send(text);
    expect(destinations()).toEqual([phone]);
  });

  it.each([
    ["un grupo", { remoteJid: "120363025246125486@g.us", participant: lid, participantPn: phone }],
    ["un estado", { remoteJid: "status@broadcast", participant: lid }],
    ["una lista de difusión", { remoteJid: "1234567890@broadcast", participant: lid }],
    ["un canal", { remoteJid: "120363419876543210@newsletter" }],
    ["un mensaje propio", { remoteJid: lid, fromMe: true }],
  ])("%s no se atiende ni enseña nada aunque traiga senderPn", async (_case, chat) => {
    const key = { ...chat, senderPn: phone };
    const clinic = await open();
    await clinic.receive({ key, message: { conversation: "turno" } }, { key, message: { audioMessage: {} } }, { key, ...undecryptable });
    expect(people()).toEqual([]);
    expect(destinations()).toEqual([]);
    await clinic.send(text);
    expect(destinations()).toEqual([phone]);
    await clinic.receive({ key: fromLidWithoutNumber, message: hello });
    expect(people()).toEqual([lid]);
  });

  it("en debug dice de dónde salió la identidad, sin mostrar el número", async () => {
    const clinic = await open();
    for (const key of [fromLidWithoutNumber, fromLid, fromLidWithoutNumber, { remoteJid: "5491100000000@s.whatsapp.net" }]) {
      await clinic.receive({ key, message: hello });
    }
    const lines = mocks.debug.mock.calls.filter(([, line]) => line === "Identidad de quien escribe");
    expect(lines.map(([data]) => data)).toEqual([
      { source: "chat" }, { source: "senderPn" }, { source: "learned" }, { source: "chat" },
    ]);
    expect(JSON.stringify(mocks.debug.mock.calls)).not.toContain("5493515552345");
  });

  it("los avisos del log llevan la misma identidad que la conversación", async () => {
    const err = new Error("falla sintética");
    mocks.handleText.mockRejectedValue(err);
    mocks.handleMedia.mockRejectedValue(err);
    const clinic = await open();
    mocks.info.mockClear(); // "WhatsApp conectado."
    await clinic.receive(
      { key: fromLid },
      { key: fromLid, message: { reactionMessage: {} } },
      { key: fromLid, message: hello },
      { key: fromLid, message: { audioMessage: {} } },
    );
    expect(mocks.warn.mock.calls).toEqual([[{ jid: phone, stubType: null }, "Mensaje entrante sin contenido: se ignora"]]);
    expect(mocks.info.mock.calls).toEqual([[{ jid: phone, kinds: ["reactionMessage"] }, "Mensaje entrante sin texto: se ignora"]]);
    expect(mocks.error.mock.calls).toEqual([
      [{ err, jid: phone }, "Error procesando mensaje entrante"],
      [{ err, jid: phone }, "Error procesando mensaje entrante sin texto"],
    ]);
  });
});

describe("estado del bot en connection.update", () => {
  it("con la base sana, escribe la fila del tenant y reconecta a los 3 s", async () => {
    await startWhatsApp(vi.fn());
    await connectionUpdate(close);
    expect(mocks.upsert).toHaveBeenCalledWith({
      where: { tenantId: "legacy-tenant" },
      create: { tenantId: "legacy-tenant", connected: false },
      update: { connected: false },
    });
    expect(mocks.warn).toHaveBeenCalledTimes(1); // solo el aviso de reconexión
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.makeWASocket).toHaveBeenCalledTimes(2);
  });

  it("si falla el alta (fila ajena: P2002), la reconexión sigue y el log lleva solo el código", async () => {
    const err = Object.assign(new Error("Unique constraint failed on legacy-tenant 5491100000000"), { code: "P2002" });
    mocks.upsert.mockRejectedValue(err);
    await startWhatsApp(vi.fn());
    await expect(connectionUpdate(close)).resolves.toBeUndefined();
    expect(mocks.warn).toHaveBeenCalledWith({ code: "P2002", connected: false }, "No se pudo registrar el estado del bot");
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toMatch(/549110|legacy-tenant|Unique constraint/);
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.makeWASocket).toHaveBeenCalledTimes(2);
  });

  it("si no se puede resolver el consultorio, no escribe, loguea el código y la reconexión sigue", async () => {
    mocks.tenant.mockRejectedValue(Object.assign(new Error("tenant x sin agenda"), { name: "TenantScopeError" }));
    await startWhatsApp(vi.fn());
    await connectionUpdate(close);
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.warn).toHaveBeenCalledWith({ code: "TenantScopeError", connected: false }, "No se pudo registrar el estado del bot");
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.makeWASocket).toHaveBeenCalledTimes(2);
  });

  it("al abrir la conexión con la base caída, se loguea y no rechaza", async () => {
    mocks.upsert.mockRejectedValue(new TypeError("fetch failed"));
    await startWhatsApp(vi.fn());
    await expect(connectionUpdate({ connection: "open" })).resolves.toBeUndefined();
    expect(mocks.warn).toHaveBeenCalledWith({ code: "TypeError", connected: true }, "No se pudo registrar el estado del bot");
    expect(mocks.info).toHaveBeenCalledWith("WhatsApp conectado.");
  });
});

describe("managed WhatsApp generation", () => {
  it("compares status by key and cancels a queued reconnect when unlinked", async () => {
    const controller = new AbortController();
    const onOpen = vi.fn();
    const onClose = vi.fn();
    await startWhatsApp(vi.fn(), undefined, { tenantId: "a", authDir: "/synthetic/a" }, {
      sessionKey: "key-a", signal: controller.signal, isDesired: async () => true, onOpen, onClose,
    });
    await connectionUpdate({ connection: "open" });
    await connectionUpdate({ connection: "open" });
    await connectionUpdate(close);
    controller.abort();
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.makeWASocket).toHaveBeenCalledTimes(1);
    expect(mocks.upsert).not.toHaveBeenCalled();
    expect(mocks.updateMany).toHaveBeenCalledWith({ where: { tenantId: "a", sessionKey: "key-a" }, data: { connected: false, qr: null } });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    await expect(onOpen.mock.calls[0]![0].sendDocument("synthetic", Buffer.alloc(0), "file.pdf")).rejects.toThrow("no está conectado");
  });
});

describe("stale managed events", () => {
  it("cannot publish a QR computed after stop or consume an open for an obsolete key", async () => {
    const controller = new AbortController();
    const onOpen = vi.fn();
    await startWhatsApp(vi.fn(), undefined, { tenantId: "a", authDir: "/synthetic/a" }, {
      sessionKey: "old", signal: controller.signal, isDesired: async () => true, onOpen, onClose: vi.fn(),
    });
    mocks.updateMany.mockResolvedValueOnce({ count: 0 });
    await connectionUpdate({ connection: "open" });
    expect(onOpen).not.toHaveBeenCalled();
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);
    let release!: (value: string) => void;
    mocks.encodeQr.mockImplementationOnce(() => new Promise<string>((resolve) => { release = resolve; }));
    const qr = connectionUpdate({ qr: "synthetic" });
    await Promise.resolve();
    controller.abort();
    release("encoded");
    await qr;
    expect(mocks.end.mock.calls).toEqual([[undefined]]);
    expect(mocks.updateMany).toHaveBeenCalledTimes(1);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});

describe("independent WhatsApp session lifecycle", () => {
  let scratch: string;
  let aDir: string;
  let bDir: string;

  beforeEach(async () => {
    scratch = await mkdtemp(path.join(os.tmpdir(), "nutribot-wa-scoped-"));
    aDir = path.join(scratch, "a");
    bDir = path.join(scratch, "b");
    await Promise.all([mkdir(aDir), mkdir(bDir)]);
    mocks.useAuth.mockImplementation(async (dir: string) => ({
      state: { keys: { set: () => writeFile(path.join(dir, "keys.json"), "synthetic-keys") } },
      saveCreds: () => writeFile(path.join(dir, "creds.json"), `synthetic-${path.basename(dir)}`),
    }));
  });

  afterEach(async () => {
    await rm(scratch, { recursive: true, force: true });
  });

  async function startPair() {
    const tenantA = { tenantId: "a", authDir: aDir };
    const tenantB = { tenantId: "b", authDir: bDir };
    const receiveA = vi.fn();
    await startWhatsApp(receiveA, undefined, tenantA);
    const a = { ...mocks.handlers };
    await startWhatsApp(vi.fn(), undefined, tenantB);
    return { a, b: { ...mocks.handlers }, receiveA };
  }

  it("uses explicit auth paths and saves credentials to each session's own folder", async () => {
    const { a, b } = await startPair();
    expect(mocks.useAuth.mock.calls).toEqual([[aDir], [bDir]]);
    await Promise.all([a["creds.update"]!(null), b["creds.update"]!(null)]);
    expect(await readFile(path.join(aDir, "creds.json"), "utf8")).toBe("synthetic-a");
    expect(await readFile(path.join(bDir, "creds.json"), "utf8")).toBe("synthetic-b");
  });

  it("writes each QR to its tenant without exposing scoped QR in terminal or logs", async () => {
    const { a, b } = await startPair();
    await Promise.all([
      a["connection.update"]!({ qr: "synthetic-qr-a" }),
      b["connection.update"]!({ qr: "synthetic-qr-b" }),
    ]);
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    for (const tenantId of ["a", "b"]) {
      const data = { connected: false, qr: `data:image/png;base64,synthetic-qr-${tenantId}` };
      expect(mocks.upsert).toHaveBeenCalledWith({ where: { tenantId }, create: { tenantId, ...data }, update: data });
    }
    expect(mocks.tenant).not.toHaveBeenCalled();
    expect(mocks.renderQr).not.toHaveBeenCalled();
    expect(JSON.stringify([mocks.info.mock.calls, mocks.warn.mock.calls, mocks.error.mock.calls])).not.toContain("synthetic-qr");
  });

  it("does not publish a QR whose socket closed during encoding", async () => {
    const { a } = await startPair();
    let finishEncoding!: (value: string) => void;
    mocks.encodeQr.mockImplementationOnce(() => new Promise<string>((resolve) => { finishEncoding = resolve; }));
    const qr = a["connection.update"]!({ qr: "stale-qr" });
    await Promise.resolve();
    const closed = a["connection.update"]!(close);
    finishEncoding("data:image/png;base64,stale-qr");
    await Promise.all([qr, closed]);
    expect(mocks.upsert.mock.calls.map(([call]) => call.update)).toEqual([{ connected: false, qr: null }]);
  });

  it("reconnects only the closed session once and ignores old sockets", async () => {
    const { a, b, receiveA } = await startPair();
    const oldKeys = mocks.makeWASocket.mock.calls[0]![0].auth.keys;
    await Promise.all([a["connection.update"]!(close), a["connection.update"]!(close)]);
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.useAuth.mock.calls).toEqual([[aDir], [bDir], [aDir]]);
    await a["connection.update"]!({ connection: "open", qr: "stale" });
    await a["creds.update"]!(null);
    await oldKeys.set({});
    await a["messages.upsert"]!({ type: "notify", messages: [
      { key: { remoteJid: "123@s.whatsapp.net" }, message: { conversation: "stale" } },
    ] });
    expect(receiveA).not.toHaveBeenCalled();
    await a["connection.update"]!(close);
    await b["connection.update"]!({ connection: "open" });
    expect(vi.getTimerCount()).toBe(0);
    expect(await readdir(aDir)).toEqual([]);
    expect(mocks.upsert.mock.calls.map(([call]) => [call.where.tenantId, call.update.connected])).toEqual([
      ["a", false], ["b", true],
    ]);
  });

  it("logout drains pending credential writes and empties only the rejected session", async () => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    mocks.useAuth.mockImplementationOnce(async () => ({
      state: {},
      saveCreds: async () => {
        await pending;
        await writeFile(path.join(aDir, "creds.json"), "synthetic-a");
      },
    }));
    const { a, b } = await startPair();
    await b["creds.update"]!(null);
    const save = a["creds.update"]!(null);
    const logout = a["connection.update"]!({ ...close, lastDisconnect: { error: { output: { statusCode: 401 } } } });
    release();
    await Promise.all([save, logout]);
    expect(await readdir(aDir)).toEqual([]);
    expect(await readFile(path.join(bDir, "creds.json"), "utf8")).toBe("synthetic-b");
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.useAuth.mock.calls).toEqual([[aDir], [bDir], [aDir]]);
  });

  it("keeps the default auth path and the terminal QR for the original startup", async () => {
    mocks.useAuth.mockResolvedValueOnce({ state: {}, saveCreds: vi.fn() });
    await startWhatsApp(vi.fn(), undefined, { tenantId: "legacy-tenant" });
    await connectionUpdate({ qr: "synthetic-legacy" });
    expect(mocks.useAuth.mock.calls).toEqual([[mocks.authDir]]);
    expect(mocks.renderQr).toHaveBeenCalledWith("synthetic-legacy", { small: true });
  });
});

describe("logout de WhatsApp: se recupera solo", () => {
  const loggedOut = { connection: "close", lastDisconnect: { error: { output: { statusCode: 401 } } } };
  let scratch: string;

  beforeEach(async () => {
    scratch = await mkdtemp(path.join(os.tmpdir(), "nutribot-wa-"));
    mocks.authDir = path.join(scratch, "auth");
    await mkdir(path.join(mocks.authDir, "sub"), { recursive: true });
    await writeFile(path.join(mocks.authDir, "creds.json"), "{}");
    await writeFile(path.join(mocks.authDir, "sub", "pre-key-1.json"), "{}");
  });

  afterEach(async () => {
    await rm(scratch, { recursive: true, force: true });
  });

  it("borra la sesión rechazada (sin borrar la carpeta) y vuelve a arrancar para generar un QR nuevo", async () => {
    await startWhatsApp(vi.fn());
    await connectionUpdate(loggedOut);
    expect(await readdir(mocks.authDir)).toEqual([]);
    expect(mocks.error).toHaveBeenCalledWith(
      "Sesión cerrada (logout): se borró la sesión y se genera un QR nuevo para volver a vincular.",
    );
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.makeWASocket).toHaveBeenCalledTimes(2);
  });

  it("si no puede borrar la sesión, no reintenta (evita un bucle de logout) y loguea solo el código", async () => {
    mocks.authDir = path.join(scratch, "no-es-carpeta");
    await writeFile(mocks.authDir, "x"); // readdir falla con ENOTDIR
    await startWhatsApp(vi.fn());
    await expect(connectionUpdate(loggedOut)).resolves.toBeUndefined();
    expect(mocks.error).toHaveBeenCalledWith(
      { code: "ENOTDIR" },
      "Sesión cerrada (logout) y no se pudo borrar la sesión: hay que borrarla a mano y reiniciar el bot.",
    );
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.makeWASocket).toHaveBeenCalledTimes(1);
  });
});
