import { Files } from "lucide-react";
import { requirePageContext } from "@/lib/tenant-context";
import { listTemplates } from "@nutri-bot/db/domain";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { NewTemplateDialog } from "./new-template-dialog";
import { TemplatesTable } from "./templates-table";
import { PlantillasTabs } from "./plantillas-tabs";

export const dynamic = "force-dynamic";

export default async function PlantillasPage() {
  const access = await requirePageContext();
  const templates = await listTemplates({ tenantId: access.tenantId });

  return (
    <div>
      <PageHeader
        title="Plantillas"
        description="Planes reutilizables que podés aplicar a cualquier paciente en un click."
        action={<NewTemplateDialog />}
      />
      <PlantillasTabs active="planes" />

      {templates.length === 0 ? (
        <Card>
          <EmptyState
            icon={Files}
            title="Todavía no creaste ninguna plantilla"
            description="Armá una vez las comidas de un plan tipo y aplicalo a cualquier paciente."
            action={<NewTemplateDialog variant="secondary" />}
          />
        </Card>
      ) : (
        <Card padding="none">
          {/* HU-020: estado y origen para el chip "Borrador" y el subtítulo de importadas. */}
          <TemplatesTable
            rows={templates.map((t) => ({
              id: t.id,
              title: t.title,
              notes: t.notes,
              status: t.status,
              origin: t.origin,
              reviewed: t.reviewedAt !== null,
            }))}
          />
        </Card>
      )}
    </div>
  );
}
