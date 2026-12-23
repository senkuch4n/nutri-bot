import type { WAMessageKey } from "@whiskeysockets/baileys";

type SenderKey = Pick<WAMessageKey, "remoteJid" | "senderPn">;

/** Una persona que escribió por la conexión: su teléfono, su `@lid` y el último chat que usó (uno de los dos). */
type Contact = { phone: string; lid: string; chat: string };

/** Teléfono como lo manda WhatsApp: `<dígitos>@s.whatsapp.net`, con o sin dispositivo (`:12`).
 *  De 8 a 15 dígitos, igual que `parsePhoneInput` en el panel. */
const PHONE_JID = /^([1-9]\d{7,14})(?::\d+)?@s\.whatsapp\.net$/;

/** El teléfono que el servidor de WhatsApp informa para un chat `@lid` (`senderPn`), si es válido. */
function senderPhone({ remoteJid, senderPn }: SenderKey): string | undefined {
  const digits = remoteJid?.endsWith("@lid") ? PHONE_JID.exec(senderPn ?? "")?.[1] : undefined;
  return digits ? `${digits}@s.whatsapp.net` : undefined;
}

/**
 * Personas que escribieron por UNA conexión de WhatsApp (un consultorio). Solo en memoria.
 *
 * WhatsApp entrega muchos chats con un id opaco (`<dígitos>@lid`) en vez del número. La identidad es el
 * teléfono, el mismo JID con el que el panel guarda a la paciente; pero se le escribe al chat que ella usó:
 * Baileys cifra con una sesión distinta para cada dirección, y si se contesta en la otra, el mensaje
 * siguiente de la persona puede no descifrarse.
 *
 * Se confía en `senderPn` igual que en `remoteJid`: los dos son atributos que pone el servidor de WhatsApp
 * al entregar el mensaje, no parte del contenido que manda la persona.
 */
export function createContactBook() {
  /** Cada contacto está dos veces: por su teléfono y por su `@lid`. */
  const contacts = new Map<string, Contact>();

  return {
    /** Aprende de la clave de un mensaje que escribió una persona. Si el par teléfono–`@lid` cambió, manda
     *  el último: se olvida lo que se sabía de los dos. */
    learn(key: SenderKey): void {
      const chat = key.remoteJid ?? "";
      const phone = senderPhone(key);
      let contact = contacts.get(chat);
      if (phone && contact?.phone !== phone) {
        for (const old of [contact, contacts.get(phone)]) {
          if (!old) continue;
          contacts.delete(old.phone);
          contacts.delete(old.lid);
        }
        contact = { phone, lid: chat, chat };
        contacts.set(phone, contact).set(chat, contact);
      }
      if (contact) contact.chat = chat;
    },

    /** Identidad de quien escribe: el teléfono de la clave, el ya aprendido para ese `@lid` o, si no hay, el
     *  chat como llegó. */
    identify(key: SenderKey): { jid: string; source: "senderPn" | "learned" | "chat" } {
      const chat = key.remoteJid ?? "";
      const phone = senderPhone(key);
      if (phone) return { jid: phone, source: "senderPn" };
      const known = contacts.get(chat)?.phone;
      return known && known !== chat ? { jid: known, source: "learned" } : { jid: chat, source: "chat" };
    },

    /** Chat al que se manda lo que es para `jid`: el último que usó esa persona o, si no se conoce, `jid`. */
    chatFor(jid: string): string {
      return contacts.get(jid)?.chat ?? jid;
    },
  };
}
