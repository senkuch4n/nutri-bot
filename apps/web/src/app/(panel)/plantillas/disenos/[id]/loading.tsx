import { DesignerSkeleton } from "@/components/document-designer/designer-shell";

// HU-032a-2 (SDD 8.1 3e, frame 10:3339): esqueleto de los 3 paneles del editor.
export default function DesignEditorLoading() {
  return (
    <div role="status" aria-busy="true" className="fixed inset-0 z-40 flex flex-col bg-background">
      <span className="sr-only">Cargando…</span>
      <DesignerSkeleton />
    </div>
  );
}
