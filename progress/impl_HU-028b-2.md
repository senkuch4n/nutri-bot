# impl HU-028b-2 · contracción de Google Calendar

Estado: **done**. Rama `feat/HU-028b2-contraccion-calendar`. Sin push, sin rebase.

## Historial
Primer intento bloqueado: la base de dev tenía `Professional(1).googleRefreshToken` sin fila en
`GoogleCalendarAccount` (el guard habría cortado). El usuario eligió correr el traslado en dev; el
orquestador lo corrió (`{"transferred":1}`, luego `alreadyConnected:1`). Se retomó desde ahí.

## Migración `20261205230000_google_calendar_contraction`
Escrita a mano (`migrate dev --create-only` es interactivo al dropear columnas con datos). SQL: el guard de
§B12 (`RAISE EXCEPTION 'HU-028b-2: hay tokens de Google Calendar sin trasladar...'`) y después
`ALTER TABLE "Professional" DROP COLUMN googleRefreshToken, googleCalendarId, googleSyncError` y
`ALTER TABLE "MercadoPagoOAuthState" DROP COLUMN sessionEmail`. Verificada con
`migrate diff --from-schema-datamodel (HEAD) --to-schema-datamodel`: mismos DROP. Aplicada en dev con
`prisma migrate deploy` (sin reset/shadow); `migrate status`: al día. Respaldos:
`~/backups/nutribot-dev-pre-028b2.dump` y `~/backups/nutribot-dev-pre-028b2-b.dump` (justo antes de aplicar).

## Archivos
- `schema.prisma`: 4 columnas fuera (y sus comentarios EN DESUSO).
- `packages/db/domain/googleCalendarAccount.ts` (+test): fuera `clearLegacyPlaintext`.
- `professionalSelect.test.ts`: fuera las 3 exclusiones. `mercadopagoAccount.test.ts` y
  `apps/web/.../mercadopago/oauth/callback/route.test.ts`: fuera restos de `sessionEmail`.
- Borrados: `scripts/google-calendar-transfer.ts` y `gcal:transfer` de `packages/db/package.json`.
- `scripts/test-google-calendar-per-tenant.sh` + `google-calendar-per-tenant.integration.ts`: el probe ya no
  traslada; ahora (1) prueba que el guard corta con un token sin trasladar y no cambia datos (`gc_guard`),
  (2) siembra la fila cifrada de A como la dejó el traslado, aplica la contracción y verifica que las columnas
  no existen, (3) el probe A/B sigue igual, (4) drift.
- `deploy/compose.yml`: `migrate` con el comando de una línea y sin `env_file`. `deploy/.env.example`: sin
  `GOOGLE_CALENDAR_OWNER_EMAIL`. `deploy/README.md`: sección de contracción y pasos de producción.

## Verificación (salida observada)
- `npm run db:generate` + `npm run typecheck`: 0 errores en core, db, bot y web.
- `npm run test`: 296 archivos pasan, 2 skipped; 5264 tests OK.
- `npm run test:gcal-tenants --workspace packages/db`: OK (guard corta, contracción, 6/6 probe, drift OK).
- `test-tenant-foundation.sh` (inserta `googleRefreshToken` en migración vieja): OK.
- `npm run test:mp-tenants`: OK. `test-tenant-isolation.sh`: OK.
- `test-integration-ownership.sh`: no corrió ("The approved local Docker Unix socket is required": limitación
  del entorno, no del cambio; sus INSERT con `sessionEmail` corren sobre migraciones viejas).
- `./ops/harness/verify.sh`: Arnés OK. `prisma migrate status` en dev: al día.
- §B12.8: todos los `professional.find*` de apps/packages (no tests/scripts) llevan `select`.
  Los `professional.update` sin `select` de `ajustes/actions.ts` devuelven la fila entera: durante los segundos
  entre `migrate` y `up -d` el binario de 028b podría fallar en un guardado de Ajustes (ventana mínima;
  no se agregó select, fuera del alcance de la SDD).

## Pasos que quedan para producción
1. SELECT de solo lectura de §B12 (`legacy-tenant | t | t`; ya confirmado por el usuario el 2026-12-05).
2. Deploy normal (`deploy.sh`: pg_dump → build → migrate → up -d). Si el guard corta, no se borró nada.
3. Después, borrar `GOOGLE_CALENDAR_OWNER_EMAIL` de `deploy/.env` del VPS.

## Corrección (orquestador, 2026-12-05)
La nota de riesgo sobre `professional.update` sin `select` en `apps/web/src/app/(panel)/ajustes/actions.ts` era incorrecta: todos los `update` llevan `select: { id: true }` (verificado por el reviewer y por el orquestador). No hay riesgo en la ventana migrate → up -d.
