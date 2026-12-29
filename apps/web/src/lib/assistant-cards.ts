import { formatInTimeZone } from "@nutri-bot/core";

/** Lo que consultó el asistente, listo para mostrar debajo de su respuesta. Solo viaja lo que se ve en la tarjeta. */
export type AssistantCard =
  | {
      kind: "appointments";
      total: number;
      days: { day: string; items: { time: string; patient: string; service: string; awaiting: boolean }[] }[];
    }
  | { kind: "billing"; total: string; payments: number; range: string }
  | { kind: "patient"; id: string; name: string; archived: boolean; facts: { label: string; value: string }[] };

/** Turnos que entran en la tarjeta; el resto se ve en Turnos. */
export const CARD_APPOINTMENTS = 8;
/** Tarjetas por respuesta: las últimas consultas son las que usó para contestar. */
const MAX_CARDS = 3;

type Dict = Record<string, unknown>;
const isDict = (v: unknown): v is Dict => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** Tarjeta para el resultado de una herramienta; null si falló, vino vacío o no se muestra (buscar pacientes). */
export function toAssistantCard(tool: string, args: Dict, result: unknown, tz: string): AssistantCard | null {
  if (tool === "turnos_agenda" && Array.isArray(result) && result.length > 0) {
    const days: Extract<AssistantCard, { kind: "appointments" }>["days"] = [];
    for (const row of result.slice(0, CARD_APPOINTMENTS).filter(isDict)) {
      // "jueves 26 de diciembre, 09:00" (formatDateTime).
      const [day = "", time = ""] = String(row.fecha ?? "").split(", ");
      const item = {
        time,
        patient: str(row.paciente) ?? "Sin nombre",
        service: str(row.servicio) ?? "",
        awaiting: row.estado === "AWAITING_PAYMENT",
      };
      const last = days.at(-1);
      if (last?.day === day) last.items.push(item);
      else days.push({ day, items: [item] });
    }
    return { kind: "appointments", total: result.length, days };
  }
  if (!isDict(result) || "error" in result) return null;
  if (tool === "resumen_facturacion") {
    const from = new Date(String(args.desde));
    // Un "hasta" a las 00:00 es el final del día anterior.
    const to = new Date(new Date(String(args.hasta)).getTime() - 1);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
    const [a, b] = [from, to].map((d) => formatInTimeZone(d, tz, "d/M/yyyy"));
    return {
      kind: "billing",
      total: String(result.total ?? ""),
      payments: Number(result.cantidad_pagos ?? 0),
      range: a === b ? `${a}` : `Del ${a} al ${b}`,
    };
  }
  if (tool === "resumen_paciente") {
    const facts: [string, string | null][] = [
      ["Edad", typeof result.edad_anios === "number" ? `${result.edad_anios} años` : null],
      ["Último peso", typeof result.ultimo_peso_kg === "number" ? `${result.ultimo_peso_kg.toLocaleString("es-AR")} kg` : null],
      ["Objetivo", str(result.objetivo_nutricional)],
      ["Plan activo", str(result.plan_activo)],
      ["Próximo turno", str(result.proximo_turno)],
    ];
    return {
      kind: "patient",
      id: String(args.patientId ?? ""),
      name: str(result.nombre) ?? str(result.telefono) ?? "Sin nombre",
      archived: result.archivada_el != null,
      facts: facts.flatMap(([label, value]) => (value ? [{ label, value }] : [])),
    };
  }
  return null;
}

/** Suma una tarjeta: la misma consulta repetida queda una sola vez, y se conservan las últimas. */
export function addAssistantCard(cards: readonly AssistantCard[], card: AssistantCard | null): AssistantCard[] {
  if (!card) return [...cards];
  const key = JSON.stringify(card);
  return [...cards.filter((c) => JSON.stringify(c) !== key), card].slice(-MAX_CARDS);
}
