# Review — HU-028b-2 (contracción de Google Calendar)

**Veredicto:** APPROVED

Alcance revisado: `git diff feat/HU-029c-cobros...HEAD` (sin los commits `docs(harness)`).

## Checkpoints
- C1 (arnés): [x] el diff de producto no toca `backlog/` ajeno; `verify.sh` lo reportó el implementer, no lo re-corrí (fuera de foco de esta entrega).
- C2 (documentos): [x] SDD §B12 pasos 1-8 cubiertos (ver abajo); sin contrato nuevo.
- C3 (arquitectura): [x]
  - Migración `20261205230000_google_calendar_contraction/migration.sql`: el `DO $$` guard (l. 2-12) va antes de cualquier DROP y es idéntico al de §B12 (token no nulo con `tenantId` NULL o sin fila en `GoogleCalendarAccount` -> `RAISE EXCEPTION`). Los DROP son exactamente 4: `Professional.googleRefreshToken/googleCalendarId/googleSyncError` y `MercadoPagoOAuthState.sessionEmail`. Nada más. Coincide con los 4 campos borrados de `schema.prisma` (hunks en l. ~238 y ~770). Ninguna columna NOT NULL nueva.
  - Sin referencias vivas: grep de `googleRefreshToken|googleCalendarId|googleSyncError|sessionEmail|google-calendar-transfer|gcal:transfer|GOOGLE_CALENDAR_OWNER_EMAIL` en apps, packages y deploy (fuera de migraciones históricas y docs) solo da: textos de UI en `packages/core/src/settings-options.ts:132,137-138` y `apps/web/.../ajustes/*` (son claves de textos, no columnas), prosa del README, y scripts de prueba que insertan en migraciones viejas (ver dudas). `professionalSelect.test.ts` sin las 3 exclusiones; `PROFESSIONAL_SELECT` no las contiene.
  - `googleCalendarAccount.ts`: se quitó `clearLegacyPlaintext` y las variables `agendaOwner` ya sin uso; typecheck lo confirma.
  - Traslado retirado: `scripts/google-calendar-transfer.ts` y `gcal:transfer` fuera.
  - Ventana §B12.8: todos los `professional.update/find*` de código de producción llevan `select` (verificado uno por uno: `ajustes/actions.ts` l. 77-80, 105-111, 132-135, 199, 259-266, 301-304; `professionalAssets.ts`; `logo/route.ts`; `plan-pdf-generation.ts`; `tenant-context.ts:205`; `tenantOnboardingProvisioning.ts`). La nota del implementer ("`professional.update` sin `select` en `ajustes/actions.ts` devuelve la fila entera") es **incorrecta**: hoy todos tienen `select: { id: true }`. No hay nada que agregar en esta entrega; además, agregar `select` en 028b-2 no ayudaría al binario viejo (que corre su propio código), así que el riesgo de la ventana depende solo de lo que ya esté en 028b, y ahí también llevan `select`. Sin hallazgo.
  - Deploy: `deploy/compose.yml` `migrate` vuelve al comando de una línea y sin `env_file`; `deploy/.env.example` sin `GOOGLE_CALENDAR_OWNER_EMAIL`; `deploy/README.md` documenta guard, SELECT previo, borrado de la variable en el VPS después del deploy y rollback por `pg_dump`.
  - Sin cambios en bot ni web de producción salvo el test `mercadopago/oauth/callback/route.test.ts` (quita `sessionEmail`).
- C4 (verificación): [x]
  - `npm run typecheck`: limpio (core, db, bot, web).
  - `npm run test`: 295 archivos pasan, 2 skipped, **1 falló por timeout de 5000 ms** en `apps/bot/src/whatsapp-self-service.test.ts` ("two owners operate independent WhatsApp sessions"), con la máquina cargada (suite de 662 s). Archivo no tocado por la entrega; re-corrido solo: pasa (230 ms). Flaky por carga, no bloqueante.
  - Probe de dos consultorios (`test-google-calendar-per-tenant.sh` + `.integration.ts`): rehecho de forma coherente: prueba que el guard corta con un token sin trasladar y no cambia datos, siembra la fila cifrada como la dejó el traslado, aplica la contracción, verifica que las 4 columnas no existen (l. 135), mantiene A/B y drift. Lo leí; no lo re-corrí (Docker/base) y me apoyo en el informe del implementer para esa ejecución.
- C5 (cierre): [x] `progress/impl_HU-028b-2.md` existe y describe lo tocado.

## Cambios requeridos
Ninguno.

## Dudas (no bloqueantes)
- `packages/db/scripts/test-integration-ownership.sh` no corrió en el entorno del implementer (sin socket Docker). Revisé que sus INSERT con `sessionEmail` corren sobre un set truncado de migraciones (hasta `integration_ownership`, l. 24-27), así que no chocan con la contracción. Conviene correrlo donde haya Docker.
- `deploy/README.md` (sección 028b): la lista "Antes de mergear a `main` (028b, ya hecho)" arranca en el ítem "2." tras borrar el 1; cosmético.
- Corregir en `progress/impl_HU-028b-2.md` la nota sobre `ajustes/actions.ts` (es inexacta) para no generar un seguimiento inexistente.
- Antes de deploy: la migración es irreversible salvo `pg_dump`; `deploy.sh` ya lo hace antes de migrar.
