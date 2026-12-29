import { MorphDialogContentReady } from "@/components/primitives/morph-dialog";
import { ConsultationDetail } from "@/app/(panel)/pacientes/[id]/consultas/[consultationId]/consultation-detail";

export const dynamic = "force-dynamic";

/** La consulta dentro del modal de la ficha (mismo diálogo y tamaño; lo pone el layout de `(.)[id]`). */
export default async function ConsultationModalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; consultationId: string }>;
  searchParams: Promise<{ isak?: string | string[]; aviso?: string | string[] }>;
}) {
  const [{ id, consultationId }, { isak, aviso }] = await Promise.all([params, searchParams]);
  return (
    <>
      <MorphDialogContentReady />
      <ConsultationDetail id={id} consultationId={consultationId} isak={isak} aviso={aviso} variant="modal" />
    </>
  );
}
