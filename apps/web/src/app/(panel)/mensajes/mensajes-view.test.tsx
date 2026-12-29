import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("./actions", () => ({ markInquiryAnsweredAction: vi.fn(), sendInquiryReplyAction: vi.fn(), retryInquiryReplyAction: vi.fn() }));

import { MENSAJES_TEXT as T, MensajesView, replyUrl, withOutgoing, type InquiryRow, type ReplyRow } from "./mensajes-view";

function row(id: string, over: Partial<InquiryRow> = {}): InquiryRow {
  return {
    id,
    status: "PENDING",
    patientId: `p-${id}`,
    name: `Paciente ${id}`,
    initials: "P",
    phoneLabel: "+54 9 351 000-4187",
    waUrl: "https://wa.me/5493510004187",
    nextAppointment: null,
    plan: null,
    whenLabel: "9:15",
    receivedLabel: "Hoy, 9:15",
    receivedISO: "2026-12-26T12:15:00.000Z",
    receivedSort: 1,
    answeredLabel: null,
    answeredSort: 0,
    afterHours: false,
    body: "Hola",
    replies: [],
    ...over,
  };
}
const answered = (id: string, over: Partial<InquiryRow> = {}) =>
  row(id, { status: "ANSWERED", answeredLabel: "Respondida ayer", answeredSort: 1, ...over });
const reply = (over: Partial<ReplyRow> = {}): ReplyRow => ({ id: "o1", key: "k1", body: "Sí, dale", status: "SENT", sentLabel: "Hoy, 10:20", ...over });
const render = (rows: InquiryRow[], connected = true) => renderToStaticMarkup(<MensajesView rows={rows} connected={connected} />);
const detail = (html: string) => /<section[\s\S]*<\/section>/.exec(html)?.[0] ?? "";

describe("MensajesView", () => {
  it("abre la consulta que más espera, con su contexto y un globo por mensaje", () => {
    const html = render([
      row("nueva", { receivedSort: 9 }),
      row("vieja", { receivedSort: 2, body: "Hola!\n\nUna consulta", nextAppointment: "Mañana, 10:00", plan: "Plan sin gluten" }),
      answered("lista"),
    ]);
    expect(html).toContain(T.pendingSummary(2));
    expect(html).toContain(T.pending(2));
    const panel = detail(html);
    expect(panel).toContain('aria-label="Consulta de Paciente vieja"');
    expect(panel).toContain("Mañana, 10:00");
    expect(panel).toContain("Plan sin gluten");
    expect(panel).toMatch(/<p[^>]*>Hola!<\/p><p[^>]*>Una consulta<\/p>/);
  });

  it("muestra antes lo que ya había consultado la misma persona, y nada de las demás", () => {
    const panel = detail(
      render([
        row("a", { patientId: "ana", receivedSort: 5, body: "Pregunta de hoy" }),
        answered("b", { patientId: "ana", receivedSort: 1, body: "Pregunta anterior" }),
        answered("c", { receivedSort: 2, body: "De otra persona" }),
      ]),
    );
    expect(panel.indexOf("Pregunta anterior")).toBeGreaterThan(-1);
    expect(panel.indexOf("Pregunta anterior")).toBeLessThan(panel.indexOf("Pregunta de hoy"));
    expect(panel).not.toContain("De otra persona");
  });

  it("si el contacto no muestra su número, igual se le responde desde acá, sin link al chat", () => {
    const panel = detail(render([row("a", { waUrl: null })]));
    expect(panel).toContain("<textarea");
    expect(panel).toContain(T.send("Paciente a"));
    expect(panel).not.toContain(T.openWhatsApp);
  });

  it("muestra lo respondido con el estado de cada envío", () => {
    const panel = (r: ReplyRow, connected = true) => detail(render([row("a", { replies: [r] })], connected));
    expect(panel(reply())).toContain(`${T.sent} · Hoy, 10:20`);
    expect(panel(reply({ status: "PENDING" }))).toContain(T.sending);
    expect(panel(reply({ status: "PENDING" }), false)).toContain(T.waiting);
    expect(panel(reply({ status: "FAILED" }))).toContain(T.retry);
    expect(panel(reply())).not.toContain(T.retry);
  });

  it("con WhatsApp desconectado lo avisa y ofrece conectarlo", () => {
    expect(detail(render([row("a")], false))).toContain(T.disconnected);
    expect(detail(render([row("a")], false))).toContain('href="/ajustes/whatsapp"');
    expect(detail(render([row("a")]))).not.toContain(T.disconnected);
  });

  it("sin nada por responder dice que está al día y deja las respondidas a mano", () => {
    const html = render([answered("a")]);
    expect(detail(html)).toContain(T.doneTitle);
    expect(html).toContain(T.answered);
    expect(html).toContain("Paciente a");
    expect(detail(render([]))).toContain(T.doneTitle);
  });

  it("el buscador aparece recién con muchas consultas", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => row(String(i)));
    expect(render(many(8))).not.toContain(T.search);
    expect(render(many(9))).toContain(T.search);
  });
});

describe("replyUrl", () => {
  it("lleva lo escrito al campo de WhatsApp; vacío, abre solo el chat", () => {
    expect(replyUrl("https://wa.me/549", "  Sí, 200 ml & listo\n¿ok? ")).toBe("https://wa.me/549?text=S%C3%AD%2C%20200%20ml%20%26%20listo%0A%C2%BFok%3F");
    expect(replyUrl("https://wa.me/549", "  ")).toBe("https://wa.me/549");
  });
});

describe("withOutgoing", () => {
  const sending = reply({ id: null, status: "SENDING" });

  it("lo recién enviado se ve en el acto y la consulta pasa a respondida", () => {
    const [a, b] = withOutgoing([row("a"), row("b")], new Map([["a", [sending]]]));
    expect(a).toMatchObject({ status: "ANSWERED", replies: [sending] });
    expect(b).toMatchObject({ status: "PENDING", replies: [] });
  });

  it("cuando el servidor devuelve la misma clave, no se duplica", () => {
    const [a] = withOutgoing([answered("a", { replies: [reply()] })], new Map([["a", [sending]]]));
    expect(a!.replies).toEqual([reply()]);
  });
});
