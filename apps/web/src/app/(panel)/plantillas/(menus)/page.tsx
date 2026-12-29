import { requirePageContext } from "@/lib/tenant-context";

export const dynamic = "force-dynamic";

/** Leer un menú no pide nada más que la lista: lo muestra layout.tsx. */
export default async function PlantillasPage() {
  await requirePageContext();
  return null;
}
