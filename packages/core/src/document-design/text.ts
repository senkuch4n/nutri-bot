// HU-032a: textos exactos de la UI de "Diseños de PDF" (SDD 5.2, voseo).
// Subpath propio (`@nutri-bot/core/document-design/text`): los componentes cliente lo importan sin
// arrastrar zod al bundle. El nombre de una copia ("X (copia)", "X (copia 2)") lo arma copyDesignName (helpers.ts).

export const DESIGN_TEXT = {
  systemName: "Numa",
  systemBadge: "Del sistema · solo lectura",
  defaultBadge: "Predeterminado",
  emptyGallery: "Todavía no creaste diseños. Empezá desde cero o duplicá el de Numa.",
  newDesign: "Nuevo diseño",
  duplicateClassic: "Duplicar el de Numa",
  nameInvalid: "El nombre tiene que tener entre 1 y 80 caracteres.",
  imageInvalid: "La imagen tiene que ser PNG o JPG de hasta 2 MB.",
  assetQuota: "Llegaste al máximo de 30 imágenes. Eliminá alguna que no uses.",
  assetInUse: "Esta imagen se usa en un diseño. Quitala del diseño antes de eliminarla.",
  designLimit: "Llegaste al máximo de 100 diseños.",
  invalidContent: "El diseño tiene contenido no válido.",
  saved: "Diseño guardado",
  saveFailed: "No pudimos guardar el diseño. Probá de nuevo.",
  statusSaved: "Guardado",
  statusDirty: "Cambios sin guardar",
  statusSaving: "Guardando…",
  unsavedTitle: "¿Guardar los cambios?",
  unsavedDescription: "Si salís sin guardar, se pierde lo último que hiciste.",
  saveAndLeave: "Guardar y salir",
  leave: "Salir sin guardar",
  stay: "Seguir editando",
  conflict:
    "Este diseño cambió en otra sesión. Podés recargarlo (perdés tus cambios) o guardarlo como copia.",
  reload: "Recargar",
  saveAsCopy: "Guardar como copia",
  archiveDefault:
    "Este es tu diseño predeterminado. Si lo archivás, los PDF nuevos salen con el diseño de Numa.",
  previewLoading: "Generando vista previa…",
  smallScreen: "Para editar diseños usá una pantalla más grande",
  notAvailable: "No disponible",
  renderFailed: (name: string) =>
    `No pudimos generar el PDF con el diseño ${name}. Revisá el diseño o generalo con el diseño de Numa.`,
  generateWithSystem: "Generar con el de Numa",
  planDesignLine: (name: string) => `Diseño: ${name}`,
  changeDesign: "Cambiar",
  lastPdfLine: (date: string, name: string | null) =>
    name ? `Último PDF: ${date} · Diseño: ${name}` : `Último PDF: ${date}`,
  designChanged: "El diseño cambió desde el último PDF",
  regenerate: "Volver a generar",
  renderBusy: "Hay otros PDF generándose. Probá de nuevo en unos segundos.",
} as const;
