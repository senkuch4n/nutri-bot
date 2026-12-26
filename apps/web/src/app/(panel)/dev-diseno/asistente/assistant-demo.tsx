"use client";

import { assistantOpening } from "@nutri-bot/core";
import type { AssistantCard } from "@/lib/assistant-cards";
import type { AssistantMessage, AssistantState } from "../../asistente/actions";
import { AssistantChat } from "../../asistente/assistant-chat";

const DAY = "sábado 26 de diciembre";
const ANSWERS: { match: RegExp; content: string; cards?: AssistantCard[] }[] = [
  {
    match: /turnos|semana|seña/i,
    content: "Mañana tenés **3 turnos**, el primero a las 9. A Lucía le falta pagar la seña.",
    cards: [
      {
        kind: "appointments",
        total: 3,
        days: [
          {
            day: DAY,
            items: [
              { time: "09:00", patient: "Ana Ejemplo", service: "Primera consulta", awaiting: false },
              { time: "10:30", patient: "Lucía Muestra", service: "Control mensual", awaiting: true },
              { time: "16:00", patient: "Pedro Prueba", service: "Control mensual", awaiting: false },
            ],
          },
        ],
      },
    ],
  },
  {
    match: /cobr/i,
    content: "Este mes cobraste **$ 248.500** en 14 pagos.",
    cards: [{ kind: "billing", total: "$ 248.500", payments: 14, range: "Del 1/12/2026 al 31/12/2026" }],
  },
  {
    match: /contame/i,
    content: "Ana viene bien:\n- Bajó 1,2 kg desde el último control\n- Tiene un plan activo\n- Vuelve mañana a las 9",
    cards: [
      {
        kind: "patient",
        id: "demo",
        name: "Ana Ejemplo",
        archived: false,
        facts: [
          { label: "Edad", value: "34 años" },
          { label: "Último peso", value: "67,8 kg" },
          { label: "Plan activo", value: "Plan de diciembre" },
          { label: "Próximo turno", value: `Primera consulta el ${DAY}, 09:00` },
        ],
      },
    ],
  },
];

/** "error" en la pregunta prueba la falla. */
async function fakeAsk(history: AssistantMessage[], question: string): Promise<AssistantState> {
  await new Promise((r) => setTimeout(r, 2200));
  if (/error/i.test(question)) return { ok: false, messages: history };
  const answer = ANSWERS.find((a) => a.match.test(question));
  return {
    ok: true,
    messages: [
      ...history,
      { role: "user", content: question },
      { role: "assistant", content: answer?.content ?? "Solo puedo ayudarte con tu agenda, tus pacientes y tus cobros.", cards: answer?.cards },
    ],
  };
}

const TZ = "America/Argentina/Buenos_Aires";
const OPENING = assistantOpening(
  [
    { startsAt: new Date("2026-12-26T09:00:00-03:00"), awaiting: false, patientId: "demo-1", patientName: "Ana Ejemplo" },
    { startsAt: new Date("2026-12-26T10:30:00-03:00"), awaiting: true, patientId: "demo-2", patientName: "Lucía Muestra" },
    { startsAt: new Date("2026-12-26T16:00:00-03:00"), awaiting: false, patientId: "demo-3", patientName: "Pedro Prueba" },
  ],
  new Date("2026-12-25T18:00:00-03:00"),
  TZ,
);

export function AssistantDemo() {
  return <AssistantChat available keyEnvName="DEMO" greetingName="Leonel" opening={OPENING} ask={fakeAsk} />;
}
