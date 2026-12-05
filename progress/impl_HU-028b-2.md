# impl HU-028b-2 · contracción de Google Calendar

Estado: **blocked** (el guard de la migración cortaría en la base de dev; no se avanzó con el código).

## Qué se hizo
- Respaldo de la base de dev: `~/backups/nutribot-dev-pre-028b2.dump` (`pg_dump -Fc`, fuera del repo).
- `prisma migrate status`: "Database schema is up to date" (49 migraciones, sin drift).
- Se editó `schema.prisma` (borrar `Professional.googleRefreshToken/googleCalendarId/googleSyncError` y
  `MercadoPagoOAuthState.sessionEmail`) y se corrió `migrate dev --create-only`: Prisma abortó porque
  "the column googleRefreshToken still contains 1 non-null values" y el entorno es no interactivo. No se
  generó ni aplicó nada. Se revirtió el cambio del schema: el working tree queda limpio.

## Por qué se bloquea
Lectura (solo SELECT) en la base de dev:

```
 id | tenantId      | tok | acct
  1 | legacy-tenant | t   | f
```

`Professional(1)` tiene `googleRefreshToken` no nulo y **no existe** `GoogleCalendarAccount` para
`legacy-tenant`: el traslado de 028b nunca se aplicó en dev (la SDD §B14 paso 20 deja el `--apply` en dev
a decisión del usuario). El guard de §B12 (`RAISE EXCEPTION 'HU-028b-2: hay tokens de Google Calendar sin
trasladar...'`) cortaría la migración. No se modificaron ni borraron esos datos.

## Decisión que hace falta del usuario (una de dos)
1. Correr el traslado en dev (`npm run gcal:transfer --workspace packages/db -- --apply`, requiere
   `INTEGRATION_TOKEN_KEY` en `.env`; el calendario de dev queda con el token cifrado), o
2. Autorizar explícitamente anular el token de dev (`UPDATE "Professional" SET "googleRefreshToken" = NULL
   WHERE id = 1`; el calendario de dev se reconecta desde Ajustes).

Luego se relanza esta entrega. Nota: `migrate dev --create-only` además pide interacción al dropear
columnas con datos; con el token trasladado/anulado las columnas con valores siguen existiendo
(googleCalendarId/googleSyncError podrían tener valores), por lo que conviene escribir `migration.sql`
a mano con el SQL de §B12 (guard + DROP) y aplicar con `prisma migrate deploy`/`migrate dev`.

## Pendiente (no hecho)
Pasos 1–8 de §B12: migración, retirar `google-calendar-transfer.ts` y `gcal:transfer`, `deploy/compose.yml`,
tests (`professionalSelect.test.ts`, `googleCalendarAccount(.test).ts`, probes `test-google-calendar-per-tenant.sh`
e integration, `test-integration-ownership.sh`/`test-mercadopago-per-tenant.sh` con `sessionEmail`),
`deploy/.env.example`, `deploy/README.md`. Chequeo de §B12.8: `professional.find*` en apps/packages sin
`select` aún no revisado.
