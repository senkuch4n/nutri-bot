# Review — HU-032a-2 (HU-032 · NutriBot Studio, Galería, editor y vista previa)

**Veredicto:** APPROVED

Verificación propia: `npm run typecheck` limpio en los 4 workspaces; `npm run test`: 290 archivos pasan, 4952 tests OK, 2 skipped (exit 0). Un segundo `npm run test` lanzado en paralelo por error mostró un timeout de 5 s en un test de WhatsApp multi-owner no relacionado (carga de máquina por dos corridas simultáneas); la corrida limpia pasó completa.

## Checkpoints
- C1 (arnés): [x] El diff solo toca `backlog/HU-032.json` y `progress/current-senkuch4n.md` propios (responsable senkuch4n). `verify.sh` no lo corrí (se ejecuta en el hook Stop y CI); typecheck y tests, que son lo que el hook cubre, pasan.
- C2 (documentos): [x] Existen `docs/hu-nutribot-studio.md` y la SDD; los nombres de las acciones (`actions.ts`) coinciden con la firma de SDD 8.2, y `editor-state.ts` con 8.3 (extensiones menores: `DocumentPatch`, `saved?` en `markSaved`, `editorShortcut`).
- C3 (arquitectura): [x]
  - Autorización por consultorio: `api/disenos/imagenes/[assetId]/route.ts:15-19` usa `getTenantContext()` (401 sin sesión) y `getDocumentAssetBytes(access, assetId)` del dominio de 032a-1, por (id, tenant); ajena = 404 igual que inexistente. Cabeceras `nosniff`, CSP `default-src 'none'`, `no-store`.
  - `disenos/actions.ts`: todas las acciones arrancan con `requireTenantContext("write")` (preview `"read"`) y pasan `ctx` al dominio (`actions.ts:104-345`); el consultorio nunca sale del cuerpo (Zod sin `.strict()`, test `actions.test.ts:141`). `saveDocumentDesignAsCopyAction` verifica la fuente con `getDocumentDesign(ctx, ...)` (`:233`) y `previewDocumentDesignAction` resuelve assets con `getDocumentAssetsForRender(ctx, ids)` y rechaza si falta alguno (`:262-263`), así que no se renderiza una imagen de otro consultorio. Las páginas usan `requirePageContext` y `notFound()` para ajeno/inexistente (`[id]/page.tsx:15-17`).
  - Reuso sin duplicar: validaciones de core (`validateDesignName`, `parseDocumentDesignForSave`, `validateDesignImage`, `designImageSizeError`, `copyDesignName`), normalización de `@nutri-bot/db/media/design-image` y operaciones de `documentDesigns` de 032a-1. No hay consultas Prisma nuevas en web. No se tocó `schema.prisma` ni `packages/db/domain` (el diff no los incluye), ni el bot.
  - Sin `console.log`; el único `console.error` (`actions.ts:77,271`) no loguea contenido ni nombres. Sin TODOs.
- C4 (verificación): [x] typecheck y tests propios OK. Tests de acciones (`actions.test.ts`: sesión/tenant, not_found idéntico para ajeno, conflicto, límite, cuota, preview sin pacientes, imagen ajena) y de ruta (`route.test.ts`). Quedó pendiente, y está declarado, el recorrido manual 14.3 (ver Dudas).
- C5 (cierre): [x] `progress/impl_HU-032a-2.md` existe con desvíos declarados. No hay scripts sueltos; no se tocó la base.

## Revisión de los puntos pedidos
- Conflictos al guardar (`designer-shell.tsx:260-284`): `expectedRevision` = `savedRevision` del estado; `conflict` abre `ConflictDialog` sin perder lo editado; "Guardar como copia" usa la acción dedicada y suelta la guarda antes de navegar; "Recargar" arma `awaitingReload` + `router.refresh()` y un efecto hace `reset` con los datos del servidor. `markSaved` con `saved: sent` deja como sin guardar lo editado durante el guardado (test `editor-state.test.ts:250`). Doble clic en Guardar bloqueado por `saving`.
- `editor-state` (`editor-state.ts`): reducer puro, tope 100, coalescencia 500 ms con clave, `select` fuera del historial, `addBlock` respeta `canPlaceBlock`/límites/ids duplicados, `updateBlock` no puede cambiar id ni tipo. Los tests cubren cada regla de la SDD 8.3 (incluido el escenario deshacer/rehacer de la HU, atajos y no-ops) y prueban comportamiento real.

## Cambios requeridos
Ninguno.

## Dudas (no bloqueantes)
- El recorrido manual 14.3 (dnd-kit con teclado/puntero, móvil 390 px, vista previa real, guardas de salida) queda pendiente según el implementer; debe hacerlo el orquestador/usuario antes del merge. No lo pude verificar yo (sin navegador).
- `previewDocumentDesignAction` usa un único `parseDocumentDesign` (no el estricto de guardado): correcto para previsualizar contenido ya guardado, pero el contenido no guardado con props extra recién falla al guardar. Aceptable.
- Un `deleteDocumentAssetAction` no hace `revalidatePath`; la biblioteca de imágenes parece manejar su estado local. Sin impacto funcional visto.
