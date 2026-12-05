# impl HU-029c · Cobros y período pagado

Estado: **blocked** (drift en la base de desarrollo al crear la migración; paso 2 del checklist de la Parte C, C.8).
Rama/worktree: `feat/HU-029c-cobros` en `/Users/joelmiguelserrudo/Projects/Nutri-Bot-HU029c`. Sin código de la entrega: no se tocó nada del repo salvo este archivo.

## Qué se hizo antes del bloqueo
- `git rebase origin/develop`: ya estaba al día; última migración en develop `20261128191955_document_designs`.
- El worktree no tenía `node_modules`: `npm ci` en el worktree (sin cambios en el repo).
- La Postgres de desarrollo (`nutri-bot-db-1`, puerto 5433) estaba apagada y no arrancaba (`failed to set up container networking: network ... not found`). Se recreó el contenedor con `docker compose up -d --force-recreate db` desde `/Users/joelmiguelserrudo/Projects/Nutri-Bot` (mismo proyecto de compose, mismo volumen `nutri-bot_pgdata`; no se tocó el volumen ni sus datos).
- Respaldo previo a la migración (checklist 1): `pg_dump -Fc` fuera del repo en `~/backups/nutribot-dev-pre-hu029c-subscription-charges.dump` (4,1 MB).
- `prisma migrate status` (desde `packages/db` con el `.env` de la raíz): "47 migrations found ... Database schema is up to date!".
- Se editó `schema.prisma` según C.3.1 (enum `SubscriptionChargeStatus`, `TenantSubscription.paidUntil` + `charges`, modelo `SubscriptionCharge`, `Tenant.subscriptionCharges`) y se corrió `migrate dev --create-only --name subscription_charges` (con un pseudo-TTY vía `script`, porque Prisma exige terminal interactiva; stdin desde `/dev/null`).

## Bloqueo
`migrate dev --create-only` detectó **drift** y ofreció resetear el schema `public`. Se respondió que no (EOF) y no se creó la migración. Salida relevante:

```
- Drift detected: Your database schema is not in sync with your migration history.
[+] Added enums: PlatformAuditAction, SupportAccessMode, SupportRequestKind, SupportRequestOutcome
[+] Added tables: PlatformAuditEvent, PlatformOperator, SupportGrant (+ índices y FKs)
- The following migration(s) are applied to the database but missing from the local migrations directory: 20261129174833_platform_support_access

? We need to reset the "public" schema at "localhost:5433"  -> no
Reset cancelled.
```

Lectura: la base de desarrollo tiene aplicada `20261129174833_platform_support_access`, que **no está en `develop`** (ni en ninguna rama local que la contenga; viene de otra HU en curso, probablemente la que corre en otro worktree contra esta misma base). `migrate status` no lo muestra (dice "up to date"), pero `migrate dev` sí. Según las reglas duras (no reset, no `db push`, no shadow = dev, no `migrate diff --from-migrations` contra dev) se pára acá.

El schema.prisma del worktree se revirtió (`git checkout`) para no dejar un estado a medias: el contenido exacto está en la SDD C.3.1. No hay migración creada, ni cambios de datos en la base (solo el `pg_dump` de lectura).

## Qué hace falta para seguir (decisión del orquestador/usuario)
Una de estas, sin resetear la base:
1. Traer a este worktree la migración `20261129174833_platform_support_access` de la HU que la creó (si esa HU va a mergearse antes, esperar a que esté en `develop` y rebasar; la regla del arnés es una sola HU con migración en `implementando`), o
2. Generar la migración de la 029c contra una Postgres descartable/propia (sin la migración ajena) y aplicarla en dev recién cuando `platform_support_access` esté en `develop`, o
3. Que el usuario indique cómo reconciliar la base de dev (p. ej. otra base para esta rama).

## Pendiente (no iniciado)
Todo el checklist C.8 desde el paso 2: schema + migración, core (`subscription-billing.ts`), dominio (`syncAuthorizedPayment`, `syncSubscriptionPayment`, `reconcileSubscriptionRefunds`, estado con cobros, vista), P-b1, P-b2, P-b3 (cada uno con su test), probe, pantalla P6/P7/P8, cron del bot, `deploy/README.md`.

## Verificación
No se corrió typecheck ni tests (sin cambios de código).
