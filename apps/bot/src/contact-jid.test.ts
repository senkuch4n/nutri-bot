import { beforeEach, describe, expect, it } from "vitest";
import { createContactBook } from "./contact-jid";

const LID = "93127792677049@lid";
const PHONE = "5493515552345@s.whatsapp.net";
const OTHER_LID = "111111111111111@lid";
const OTHER_PHONE = "5491122223333@s.whatsapp.net";

let book: ReturnType<typeof createContactBook>;

beforeEach(() => {
  book = createContactBook();
});

describe("identidad de quien escribe", () => {
  it.each([
    ["sin dispositivo", PHONE],
    ["con dispositivo", "5493515552345:12@s.whatsapp.net"],
  ])("un chat @lid con senderPn se identifica por el teléfono (%s)", (_case, senderPn) => {
    expect(book.identify({ remoteJid: LID, senderPn })).toEqual({ jid: PHONE, source: "senderPn" });
  });

  it.each([
    ["ausente: número oculto", undefined],
    ["vacío", ""],
    ["solo dígitos", "5493515552345"],
    ["sin dígitos", "@s.whatsapp.net"],
    ["con letras", "abc@s.whatsapp.net"],
    ["con +", "+5493515552345@s.whatsapp.net"],
    ["corto", "0@s.whatsapp.net"],
    ["más largo que un teléfono", "5493515552345678@s.whatsapp.net"],
    ["dispositivo incompleto", "5493515552345:@s.whatsapp.net"],
    ["con algo después", "5493515552345@s.whatsapp.net.ar"],
    ["otro @lid", OTHER_LID],
    ["un grupo", "120363025246125486@g.us"],
    ["un estado", "status@broadcast"],
    ["un canal", "120363419876543210@newsletter"],
  ])("un senderPn que no es un teléfono no identifica ni enseña nada (%s)", (_case, senderPn) => {
    const key = { remoteJid: LID, senderPn };
    book.learn(key);
    expect(book.identify(key)).toEqual({ jid: LID, source: "chat" });
    expect(book.chatFor(LID)).toBe(LID);
  });

  it.each([
    "5491100000000@s.whatsapp.net",
    "120363025246125486@g.us",
    "status@broadcast",
    "1234567890@broadcast",
    "120363419876543210@newsletter",
    "",
  ])("cualquier otro chat queda igual y no enseña nada aunque traiga senderPn (%j)", (remoteJid) => {
    const key = { remoteJid, senderPn: PHONE };
    book.learn(key);
    expect(book.identify(key)).toEqual({ jid: remoteJid, source: "chat" });
    expect(book.chatFor(PHONE)).toBe(PHONE);
  });

  it("un @lid ya visto con su teléfono es la misma persona aunque después no traiga un senderPn válido", () => {
    book.learn({ remoteJid: LID, senderPn: PHONE });
    expect(book.identify({ remoteJid: LID })).toEqual({ jid: PHONE, source: "learned" });
    expect(book.identify({ remoteJid: LID, senderPn: "roto" })).toEqual({ jid: PHONE, source: "learned" });
    expect(book.identify({ remoteJid: OTHER_LID })).toEqual({ jid: OTHER_LID, source: "chat" });
  });
});

describe("chat al que se le escribe", () => {
  it("es el último que usó la persona; si no se conoce, el JID que se pidió", () => {
    expect(book.chatFor(PHONE)).toBe(PHONE);
    book.learn({ remoteJid: LID, senderPn: PHONE });
    expect(book.chatFor(PHONE)).toBe(LID);
    book.learn({ remoteJid: PHONE });
    expect(book.chatFor(PHONE)).toBe(PHONE);
    book.learn({ remoteJid: LID });
    expect(book.chatFor(PHONE)).toBe(LID);
    expect(book.chatFor(OTHER_PHONE)).toBe(OTHER_PHONE);
  });

  it("si el mismo @lid trae otro teléfono, manda el último y el anterior ya no lleva a ese chat", () => {
    book.learn({ remoteJid: LID, senderPn: PHONE });
    book.learn({ remoteJid: LID, senderPn: OTHER_PHONE });
    expect(book.identify({ remoteJid: LID })).toEqual({ jid: OTHER_PHONE, source: "learned" });
    expect(book.chatFor(OTHER_PHONE)).toBe(LID);
    expect(book.chatFor(PHONE)).toBe(PHONE);
  });

  it("si el mismo teléfono llega con otro @lid, manda el último y el anterior deja de ser esa persona", () => {
    book.learn({ remoteJid: LID, senderPn: PHONE });
    book.learn({ remoteJid: OTHER_LID, senderPn: PHONE });
    expect(book.chatFor(PHONE)).toBe(OTHER_LID);
    expect(book.identify({ remoteJid: LID })).toEqual({ jid: LID, source: "chat" });
  });
});
