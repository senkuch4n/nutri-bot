# impl HU-032a-2 · Galería, editor y vista previa (NutriBot Studio)

Estado: **done** (con el recorrido manual en navegador pendiente, ver abajo)
Rama `feat/HU-032a-2-editor` (worktree `Nutri-Bot-HU032a2`), sale de `develop` con 032a-1 mergeada (#107).
Sin migración, sin cambios en `schema.prisma`, `packages/core`, `packages/db` ni `apps/bot`.
Skills cargados: `apple-design`, `ui-animation`; autochequeo final con `web-design-guidelines`.

## Commits (uno por tarea del checklist, Conventional Commits, sin atribución a IA, sin push)

| Commit | Tarea del checklist |
|---|---|
| `cb48d72` chore(web): add dnd-kit 6.3.1 | `npm i @dnd-kit/core@6.3.1 @dnd-kit/sortable@10.0.0 @dnd-kit/utilities@3.2.2` (versiones fijas, sin `^`) |
| `57cbdbf` feat(web): pure editor state… | `editor-state.ts` + tests (antes de la UI) |
| `fcfd671` feat(web): server actions… | `disenos/actions.ts` + `actions.test.ts` |
| `6c6c075` feat(web): tenant-scoped route… | `api/disenos/imagenes/[assetId]` + test |
| `408d2d7` feat(web): Plantillas tabs… | `plantillas-tabs.tsx` + línea en `plantillas/page.tsx` |
| `f60e85e` feat(web): HTML canvas blocks… | `canvas-blocks.tsx` + `design-thumbnail.tsx` + `designer-fonts.css` (+ `canvas-branding.ts`, test) |
| `010e7a3` feat(web): PDF designs gallery… | Galería: `page`, `loading`, `gallery`, diálogos (1a–1f) + `preview-dialog.tsx` (4a/4b) |
| `441134c` feat(web): full-screen PDF design editor… | Editor (2a–2c) + estados (3a–3e) + móvil del editor (6c) |
| `f996de4` fix(web): reduced motion… | Correcciones del autochequeo `web-design-guidelines` |
| (este) docs(harness): reporte | `progress/impl_HU-032a-2.md` |

Desvío de "un commit por tarea": los ítems "Editor", "Estados (3a–3e)" y "Vista previa y móvil" del
checklist quedaron en dos commits (`010e7a3` y `441134c`) porque el shell importa la guarda, el diálogo
de conflicto y la vista previa: separarlos dejaba commits intermedios que no compilan. La vista previa
entró con la galería porque la tarjeta "Clásico" la usa.

## Archivos

Nuevos (todos en `apps/web`):

- `src/lib/document-design/editor-state.ts` (+ `.test.ts`) — reducer puro, historial (tope 100),
  coalescencia 500 ms, `isDirty`, `moveAnnouncement`, `editorShortcut`, helpers `findBlock`,
  `zoneBlocks`, `zoneLimit`, `createEditorState`.
- `src/lib/document-design/canvas-branding.ts` — `loadCanvasBranding(t)` (server-only): reusa
  `loadDesignBranding` y deja afuera los bytes (firma = marcador; logo por `/api/professional/logo`).
- `src/app/(panel)/plantillas/plantillas-tabs.tsx`; `plantillas/page.tsx` (+2 líneas: import y uso).
- `src/app/(panel)/plantillas/disenos/{page,loading,gallery,new-design-dialog,rename-design-dialog,actions}.tsx/ts` + `actions.test.ts`.
- `src/app/(panel)/plantillas/disenos/[id]/{page,loading}.tsx`.
- `src/app/api/disenos/imagenes/[assetId]/route.ts` (+ `route.test.ts`).
- `src/components/document-designer/`: `designer-shell.tsx`, `designer-topbar.tsx`, `block-library.tsx`,
  `image-library.tsx`, `design-canvas.tsx`, `canvas-blocks.tsx` (+ `canvas-blocks.test.tsx`),
  `block-chrome.tsx`, `block-properties.tsx`, `document-properties.tsx`, `property-controls.tsx`,
  `preview-dialog.tsx`, `conflict-dialog.tsx`, `design-thumbnail.tsx`, `designer-fonts.css`,
  `unsaved-guard.ts`.
- `apps/web/package.json` + `package-lock.json` (dnd-kit).

## Contrato compartido (SDD 5, 6, 8.2, 8.3)

- Las 12 server actions tienen **exactamente** los nombres y firmas de 8.2
  (`createDocumentDesignAction`, `duplicateClassicAction`, `duplicateDocumentDesignAction`,
  `renameDocumentDesignAction`, `archiveDocumentDesignAction`, `restoreDocumentDesignAction`,
  `setDefaultDocumentDesignAction`, `saveDocumentDesignAction`, `saveDocumentDesignAsCopyAction`,
  `previewDocumentDesignAction`, `uploadDocumentAssetAction`, `deleteDocumentAssetAction`) y devuelven
  `R<T>` con `code ∈ invalid | not_found | conflict | limit | busy | error` (exportado como
  `DesignActionResult<T>`).
- `EditorState` y `EditorAction` con los nombres de 8.3. Extensión (no renombre): `markSaved` acepta un
  `saved?: { doc, name }` opcional con lo que se mandó a guardar, para que lo editado mientras corre el
  guardado siga como "Cambios sin guardar" (test incluido). El `patch` de `updateDocument` se tipó como
  `DocumentPatch` (márgenes, tema, cabecera y pie sin bloques), que es lo que la SDD deja con `...`.
- Reuso total de 032a-1: validación (`parseDocumentDesign[ForSave]`, `validateDesignName`,
  `designImageSizeError`, `validateDesignImage`, `copyDesignName`, `collectDesignAssetIds`,
  `canPlaceBlock`, `createBlock`, `blankPlanDesign`, `CLASSIC_PLAN_DESIGN`, `DESIGN_TEXT`), dominio
  (`@nutri-bot/db/domain/documentDesigns`, `normalizeDesignImage`), render (`renderDesignedPlanPdf`,
  `loadDesignBranding`, `runPdfRender`, `SAMPLE_PLAN_INPUT`). No se reimplementó ninguna validación ni
  consulta.

## Spike de dnd-kit (A7.1)

Resultado: **sigue dnd-kit**, con la parte de navegador pendiente del recorrido manual.

- Verificado: `@dnd-kit/core@6.3.1`, `@dnd-kit/sortable@10.0.0`, `@dnd-kit/utilities@3.2.2` instalan sin
  conflictos de peers con React 19 (`react >= 16.8`), licencia MIT, versiones fijadas sin `^`.
  `npm run typecheck`, `npm run test` y `next build` pasan con el editor que los usa (ruta
  `/plantillas/disenos/[id]`, 297 kB de First Load JS).
- Única fricción de tipos: `listeners.onPointerDown` viene tipado como `Function`; se castea a
  `PointerEventHandler<HTMLButtonElement>` en `block-library.tsx` e `image-library.tsx`.
- **No verificado** (necesita navegador; no levanté procesos): arrastre con puntero y con teclado
  (Espacio → flechas → Espacio) en Chrome y Safari, anuncios con VoiceOver y ausencia de warnings de
  hidratación. Está en el paso 10 del recorrido manual. Si falla en Safari, el plan B de A7.1 (solo
  "Mover arriba/abajo" + agregar con clic) ya funciona sin arrastre: el editor no depende de dnd-kit
  para ninguna acción.

## Decisiones no obvias

- **Consultorio siempre de la sesión.** Envoltorios Zod no estrictos; un `tenantId` en el cuerpo se
  descarta (test). `not_found` devuelve el mismo objeto para inexistente y ajeno (test); el texto es
  local de la acción ("No encontramos ese diseño.") porque `DESIGN_TEXT` no lo tiene y la entrega no
  toca `packages/core`.
- **Errores de dominio → códigos de UI:** `design_limit`/`asset_quota` → `limit`; `asset_in_use` →
  `invalid` con `assetInUse`; `PdfRenderBusyError` → `busy`; `DesignRenderError` en la vista previa →
  `invalid` con `invalidContent`; inesperados → `error` (al guardar, `saveFailed`). Log solo con el
  nombre del error / razón, nunca contenido.
- **Sin sesión:** cada acción devuelve `{ ok: false, code: "error", error: "Acceso no autorizado" }` sin
  llamar a nada (test que recorre todos los mocks).
- **Vista previa:** valida que todas las imágenes del diseño estén en el `Map` del consultorio antes de
  renderizar (B no puede previsualizar con la imagen de A). Nunca lee planes ni pacientes (test con espías
  de `getPlan` y `prisma`).
- **Guardar como copia:** verifica que el diseño fuente sea del consultorio (`getDocumentDesign`) antes de
  crear; nombre con `copyDesignName` sobre activos **y** archivados.
- **Miniaturas en RSC** (N11): la página arma cada `DesignThumbnail` en el servidor y la galería (cliente)
  las recibe como nodos. Sin render de PDF.
- **Lienzo sin bytes:** la firma es un marcador "Firma"; el logo sale de `/api/professional/logo` solo si
  el de Ajustes es PNG/JPG (`hasLogo` = lo mismo que dibuja el PDF). En el editor, los bloques que en el PDF
  no se imprimen por dato faltante con "Ocultar" muestran un texto gris de ayuda (solo en el lienzo).
- **Teclado:** el bloque es el elemento arrastrable (`role="button"`, `aria-roledescription="bloque"`); la
  barra de acciones es **hermana**, no hija, para que Espacio/Enter en un botón no empiece un arrastre. En
  el panel izquierdo solo el puntero arrastra; Enter/Espacio = agregar (clic). Arrastre con teclado solo
  reordena dentro de la zona (la detección de colisión con teclado excluye los contenedores de zona).
  `announcements` e instrucciones en castellano; "Mover arriba/abajo" anuncia con `moveAnnouncement` en
  una región `aria-live="polite"`.
- **Arrastre entre zonas:** un bloque ya puesto se reordena dentro de su zona (el reducer solo tiene
  `moveBlock` por zona, SDD 8.3); para pasarlo a otra zona se elimina y se agrega. Desde el panel se
  suelta en cualquier zona válida (cabecera/pie solo los de 5.5; zona llena → aviso).
- **Atajos:** Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z, Ctrl+Y (no en inputs), Supr/Retroceso con selección y foco en
  el lienzo; además Cmd/Ctrl+S = Guardar (no estaba en la SDD; es el atajo esperable en un editor con
  guardado manual). Con un diálogo abierto no se aplican.
- **Cambios sin guardar:** `beforeunload` + entrada centinela en el historial que copia `history.state`
  (si no, el router de Next recarga al volver) + confirmación en "Volver". "Salir sin guardar" y
  "Guardar como copia" liberan la guarda.
- **Conflicto → Recargar:** `router.refresh()` y, cuando llegan las props nuevas, `reset` con lo del
  servidor (no se remonta el editor por revisión: se perdería el historial en cada guardado propio).
- **Pantalla chica:** `useSyncExternalStore` con snapshot de servidor = "chica": el editor se monta solo
  en el cliente ≥ 1024 px (sin desajuste de hidratación); en pantallas grandes, mientras tanto, el
  esqueleto. < 1024 px: `smallScreen` + "Vista previa" (abre el PDF en pestaña nueva; la pestaña se abre
  en el clic, antes del `await`, para que no la bloquee el navegador) + volver.
- **Movimiento:** springs/transiciones existentes del panel (Dialog, SegmentedControl, Switch). Con
  `prefers-reduced-motion` los bloques no se deslizan al reordenar y el scroll al bloque agregado no es
  suave. Sin animaciones al montar.
- **Bundle:** el editor importa `@nutri-bot/core/document-design` (trae zod al bundle de esa ruta). Se
  aceptó para no duplicar `canPlaceBlock`, `createBlock`, `validateDesignName` y los helpers; los
  componentes que solo necesitan textos usan el subpath `/text`.
- **Imágenes:** borrar pide confirmación (irreversible); no se puede borrar una que usa el diseño abierto
  (el servidor además rechaza las usadas por diseños guardados). Pre-chequeo de tipo y tamaño en el
  cliente; el servidor valida igual (magic bytes + sharp).

## Verificación (salida observada)

Todo desde la raíz del worktree, contra el HEAD `f996de4`:

- `npm run typecheck` → core, db, bot y web: `tsc --noEmit` sin errores (exit 0).
- `npm run test` → `Test Files 290 passed | 2 skipped (292)`, `Tests 4952 passed | 2 skipped (4954)`.
  Antes, solo web: `131 passed | 1 skipped`, `1741 passed | 1 skipped`. Tests nuevos de la entrega:
  `editor-state.test.ts` (32), `disenos/actions.test.ts` (56), `api/disenos/imagenes/[assetId]/route.test.ts` (4),
  `canvas-blocks.test.tsx` (5).
- `npm run build --workspace packages/core` → el workspace no tiene script `build` (npm error "missing
  script"; core se consume como fuente TS). `npm run build --workspace apps/web` → `✓ Compiled
  successfully`, exit 0. Rutas: `/plantillas/disenos` 8.11 kB / 220 kB, `/plantillas/disenos/[id]`
  235 B / 297 kB, `/api/disenos/imagenes/[assetId]` 250 B / 103 kB. Warnings de lint en
  `disenos/actions.test.ts:47` (parámetros `_a`, `_r`, `_n`, `_l` sin usar en un mock), del mismo tipo que
  los que ya había en el repo; no bloquean. El build no dejó procesos corriendo.
- `./ops/harness/verify.sh` → `Arnés OK.` (exit 0).
- `npm run test:design-tenants --workspace packages/db` (Docker descartable): no se corrió, esta entrega
  no toca `packages/db` ni la migración; es la prueba de la 032a-1.
- Base de desarrollo: no se escribió nada. Solo `npm run db:generate` (genera el cliente, no toca datos)
  porque el worktree no lo tenía. Ningún mensaje de WhatsApp ni fila en `OutboundMessage`.

## Recorrido manual (14.3) — no ejecutado por el agente

No se levantó `npm run dev` (instrucción: no dejar procesos corriendo; además el panel necesita login con
Google). Pasos para Joel, con datos propios de la prueba y borrando por id al final:

1. `/plantillas` → pestañas "Planes" / "Diseños de PDF". En "Diseños de PDF" con el consultorio sin
   diseños: "Clásico" (Del sistema · solo lectura) + mensaje vacío + "Nuevo diseño" / "Duplicar Clásico".
2. "Nuevo diseño" → nombre vacío y de 81 caracteres → "El nombre tiene que tener entre 1 y 80
   caracteres."; crear "Plan verde (TEST)" desde Clásico y otro en blanco.
3. Editor: agregar bloques con clic y arrastrando; reordenar con mouse; con teclado (Tab al bloque,
   Espacio, flechas, Espacio) **con VoiceOver** (verificar anuncios en castellano); "Mover arriba/abajo"
   anuncia la posición; cabecera y pie (logo, profesional, número de página); texto 14 pt negrita color
   acento; subir PNG (se agrega con clic); SVG y > 2 MB rechazados con el toast.
4. Deshacer/rehacer (botones y Cmd+Z / Cmd+Shift+Z; dentro de un input rige el deshacer del campo).
5. Guardar; recargar la página: mismo diseño. Con cambios sin guardar: "Diseños" pregunta; Atrás del
   navegador pregunta; cerrar pestaña muestra el aviso del navegador.
6. Dos pestañas del mismo diseño → guardar en una, después en la otra → diálogo de conflicto →
   "Guardar como copia" abre "Plan verde (TEST) (copia)"; "Recargar" trae lo del servidor.
7. Vista previa (modal con el PDF de "Paciente de ejemplo"; "Generando vista previa…").
8. Galería: marcar predeterminado; en un plan **de prueba** "Generar PDF" → "Último PDF: … · Diseño: Plan
   verde (TEST)"; editar el diseño → "El diseño cambió desde el último PDF"; archivar el predeterminado →
   confirmación (botón no rojo) → PDF legacy; "Archivados" → "Restaurar" (no vuelve a ser predeterminado).
9. Ventana de 390 px: galería en una columna sin "Nuevo diseño" (duplicar, renombrar, predeterminado y
   archivar sí); editor → "Para editar diseños usá una pantalla más grande" + "Vista previa" en pestaña
   nueva.
10. Chrome **y Safari** (criterio del spike): arrastre con puntero y teclado, sin warnings de hidratación
    en la consola.
11. Al terminar: borrar **por id** solo lo creado (diseños, imágenes, plan de prueba).

No pude ver: el comportamiento real en navegador (arrastre, anuncios del lector de pantalla, iframe del
PDF en Safari, pestaña nueva en iOS), el look contra los frames de Figma (no tuve el MCP de Figma con
sesión en este trabajo) ni la medición en el VPS.

## Bloqueos

Ninguno.
