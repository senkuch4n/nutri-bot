import { ConsultationDetail } from "./consultation-detail";

export const dynamic = "force-dynamic";

/** Página completa de la consulta (URL directa o recarga). Desde la ficha en el modal, se abre en el modal. */
export default async function ConsultationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; consultationId: string }>;
  searchParams: Promise<{ isak?: string | string[]; aviso?: string | string[] }>;
}) {
  const [{ id, consultationId }, { isak, aviso }] = await Promise.all([params, searchParams]);
  return <ConsultationDetail id={id} consultationId={consultationId} isak={isak} aviso={aviso} variant="page" />;
}
