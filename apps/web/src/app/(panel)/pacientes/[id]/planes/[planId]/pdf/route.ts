import { NextResponse } from "next/server";
import { getPlanPdf } from "@nutri-bot/db/domain";
import { getTenantContext } from "@/lib/tenant-context";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Último PDF generado del plan, para bajarlo desde el panel. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; planId: string }> }) {
  const ctx = await getTenantContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });

  // Un plan de otro consultorio o de otro paciente responde igual que uno inexistente.
  const { id, planId } = await params;
  const pdf = await getPlanPdf(ctx, planId, id);
  if (!pdf) return NextResponse.json({ error: "no encontrado" }, { status: 404, headers: NO_STORE });
  // 025d (C2/Q5): con diseño, el PDF guardado puede llevar la firma incrustada; soporte no lo descarga
  // (igual que el informe antropométrico). Va después del 404 para no distinguir planes ajenos.
  if (ctx.access?.kind === "support") {
    return NextResponse.json({ error: "no disponible en modo soporte" }, { status: 403, headers: NO_STORE });
  }

  return new NextResponse(new Uint8Array(pdf.data), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${pdf.fileName}"`,
      ...NO_STORE,
    },
  });
}
