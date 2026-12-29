"use client";

import { useCallback, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { applyCollection, revertCollection, type OwedAppointment, type PaymentsMonth } from "@nutri-bot/core";
import { notify } from "@/lib/notify";
import { collectBalancesAction, undoPaymentsAction } from "./actions";

/** Cuánto queda «Deshacer» en la fila cobrada. */
export const UNDO_MS = 8000;
/** El segundo toque de un doble clic no deshace lo que hizo el primero. */
const DOUBLE_TAP_MS = 600;
/** Después de que las filas se corren, el dedo que ya venía bajando no cobra a otra persona. */
const SETTLE_LOCK_MS = 500;

/** Fila recién cobrada: queda quieta en su lugar, con «Deshacer», hasta que se la puede retirar sin molestar. */
export interface HeldCollection {
  row: OwedAppointment;
  /** Mes en el que se cobró desde la lista. */
  month: string;
  at: number;
  paymentId: string | null;
  /** Ya no se puede deshacer. */
  expired: boolean;
}

type Change = { type: "collect"; ids: string[]; at: string } | { type: "undo"; rows: OwedAppointment[] };

/** Cobrar y deshacer, mostrados al instante: el servidor confirma después y manda la página al día. */
export function useCollections(server: PaymentsMonth, busy: () => boolean) {
  const router = useRouter();
  const [data, change] = useOptimistic(server, (state: PaymentsMonth, c: Change) =>
    c.type === "collect" ? applyCollection(state, c.ids, c.at) : revertCollection(state, c.rows),
  );
  const [, startTransition] = useTransition();
  const [held, setHeld] = useState<HeldCollection[]>([]);
  /** Pago que creó cada cobro; «Deshacer» puede llegar antes que la respuesta. */
  const requests = useRef(new Map<string, Promise<string | null>>());
  const lockedUntil = useRef(0);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  const release = useCallback((ids: readonly string[]) => {
    setHeld((list) => list.filter((h) => !ids.includes(h.row.appointmentId)));
  }, []);

  const fail = useCallback(
    (result: { error: string; reauth?: true }) => {
      notify.error(result.error);
      if (result.reauth) router.replace("/inicio");
    },
    [router],
  );

  /** false: el toque llegó justo cuando la lista se movía. */
  function collect(rows: readonly OwedAppointment[]): boolean {
    if (rows.length === 0 || performance.now() < lockedUntil.current) return false;
    const ids = rows.map((r) => r.appointmentId);
    const at = Date.now();
    setHeld((list) => [
      ...list.filter((h) => !ids.includes(h.row.appointmentId)),
      ...rows.map((row) => ({ row, month: server.month, at, paymentId: null, expired: false })),
    ]);
    startTransition(async () => {
      change({ type: "collect", ids, at: new Date(at).toISOString() });
      const request = collectBalancesAction(ids).catch(() => ({ ok: false as const, error: "No se pudo cobrar. Probá de nuevo." }));
      for (const id of ids) {
        requests.current.set(
          id,
          request.then((r) => (r.ok ? (r.collected.find((c) => c.appointmentId === id)?.paymentId ?? null) : null)),
        );
      }
      const result = await request;
      if (!result.ok) {
        release(ids);
        fail(result);
        return;
      }
      const paid = new Map(result.collected.map((c) => [c.appointmentId, c.paymentId]));
      // Lo que otra pestaña ya había cobrado no se puede deshacer desde acá.
      setHeld((list) =>
        list.flatMap((h) => {
          if (h.at !== at || !ids.includes(h.row.appointmentId)) return [h];
          const paymentId = paid.get(h.row.appointmentId);
          return paymentId ? [{ ...h, paymentId }] : [];
        }),
      );
    });
    return true;
  }

  function undo(targets: readonly HeldCollection[]) {
    const rows = targets.filter((h) => !h.expired && Date.now() - h.at > DOUBLE_TAP_MS).map((h) => h.row);
    if (rows.length === 0) return;
    const ids = rows.map((r) => r.appointmentId);
    release(ids);
    startTransition(async () => {
      change({ type: "undo", rows });
      const paymentIds = (await Promise.all(ids.map((id) => requests.current.get(id)))).filter((id): id is string => Boolean(id));
      if (paymentIds.length === 0) return;
      const result = await undoPaymentsAction(paymentIds).catch(() => ({
        ok: false as const,
        error: "No se pudo deshacer. El pago sigue registrado.",
      }));
      if (!result.ok) fail(result);
    });
  }

  /** Retira las filas que ya vencieron, salvo que el puntero o el foco estén sobre la lista. */
  const settle = useCallback(() => {
    if (busyRef.current()) return;
    setHeld((list) => {
      const rest = list.filter((h) => !h.expired);
      if (rest.length === list.length) return list;
      lockedUntil.current = performance.now() + SETTLE_LOCK_MS;
      return rest;
    });
  }, []);

  const next = held.reduce((min, h) => (h.expired ? min : Math.min(min, h.at + UNDO_MS)), Infinity);
  useEffect(() => {
    if (next === Infinity) return;
    const timer = window.setTimeout(() => {
      setHeld((list) => list.map((h) => (h.at + UNDO_MS <= Date.now() ? { ...h, expired: true } : h)));
    }, Math.max(0, next - Date.now()) + 16);
    return () => window.clearTimeout(timer);
  }, [next]);

  const anyExpired = held.some((h) => h.expired);
  useEffect(() => {
    if (anyExpired) settle();
  }, [anyExpired, settle]);

  return { data, held, collect, undo, settle };
}
